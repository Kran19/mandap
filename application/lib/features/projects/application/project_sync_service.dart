import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import '../domain/local_project_sync_metadata.dart';
import '../domain/sync_state.dart';
import '../infrastructure/local_project_store.dart';
import '../infrastructure/project_version_repository.dart';
import '../../mandap/domain/entities/mandap_layout.dart';
import '../../mandap/infrastructure/layout_serializer.dart';
import '../../../core/errors/api_exceptions.dart';


class ProjectSyncService {
  final String organizationId;
  final String projectId;
  final LocalProjectStore store;
  final ProjectVersionRepository versionRepo;

  final ValueNotifier<SyncState> _syncState = ValueNotifier(SyncState.CLEAN);
  ValueListenable<SyncState> get syncState => _syncState;

  Timer? _debounceTimer;
  bool _isSyncing = false;
  bool _disposed = false;
  int _saveGeneration = 0;

  ProjectSyncService({
    required this.organizationId,
    required this.projectId,
    required this.store,
    required this.versionRepo,
  });

  void dispose() {
    if (_disposed) return;
    _disposed = true;
    _debounceTimer?.cancel();
    _debounceTimer = null;
    _syncState.dispose();
  }

  Future<void> initialize() async {
    final meta = await store.getMetadata(projectId);
    if (_disposed) return;
    if (meta != null) {
      _updateState(meta.syncState);
      if (meta.dirty && meta.syncState != SyncState.CONFLICT) {
        _scheduleSync();
      }
    }
  }

  void _updateState(SyncState state) {
    if (_disposed) return;
    if (_syncState.value != state) {
      _syncState.value = state;
    }
  }

  /// Called by the editor whenever the layout changes.
  Future<void> onLayoutModified(MandapLayout currentLayout, String baseVersionId) async {
    if (_disposed) return;
    _saveGeneration++;
    // 1. Immediate local persistence
    await store.saveLayout(projectId, currentLayout);
    if (_disposed) return;

    final meta = LocalProjectSyncMetadata(
      projectId: projectId,
      baseVersionId: baseVersionId,
      syncState: SyncState.DIRTY,
      dirty: true,
    );
    await store.saveMetadata(meta);
    if (_disposed) return;
    _updateState(SyncState.DIRTY);

    // 2. Schedule debounced network synchronization (Auto-Save)
    _scheduleSync();
  }

  void _scheduleSync() {
    if (_disposed) return;
    _debounceTimer?.cancel();
    _debounceTimer = Timer(const Duration(seconds: 2), () {
      _performSync();
    });
  }

  static const int maxSyncPayloadBytes = 5 * 1024 * 1024;

  /// Immediately saves the current layout to the server without debouncing.
  Future<void> saveNow() async {
    if (_disposed) return;
    _debounceTimer?.cancel();
    await _performSync(forceRetry: true);
  }

  Future<void> _performSync({bool forceRetry = false}) async {
    if (_disposed || _isSyncing || _syncState.value == SyncState.CONFLICT) return;
    if (!forceRetry &&
        (_syncState.value == SyncState.OFFLINE || _syncState.value == SyncState.ERROR)) {
      return;
    }

    _isSyncing = true;
    try {
      final meta = await store.getMetadata(projectId);
      if (_disposed || meta == null || !meta.dirty || meta.baseVersionId == null) return;

      final layout = await store.getLayout(projectId);
      if (_disposed || layout == null) return;

      final startGeneration = _saveGeneration;
      _updateState(SyncState.SYNCING);
      await _updateMetaState(meta, SyncState.SYNCING);
      if (_disposed) return;

      try {
        final layoutData = LayoutSerializer.toJson(layout);
        if (utf8.encode(jsonEncode(layoutData)).length > maxSyncPayloadBytes) {
          await _updateMetaState(meta, SyncState.ERROR);
          _updateState(SyncState.ERROR);
          return;
        }

        // Perform the POST
        final newVersion = await versionRepo.createVersion(
          organizationId,
          projectId,
          layoutData: layoutData,
          expectedCurrentVersionId: meta.baseVersionId,
        );
        if (_disposed) return;

        if (_saveGeneration != startGeneration) {
          // Newer local edits landed while the POST was in flight; adopt newVersion.id and stay DIRTY
          final stillDirtyMeta = LocalProjectSyncMetadata(
            projectId: projectId,
            baseVersionId: newVersion.id,
            syncState: SyncState.DIRTY,
            dirty: true,
            lastSyncedAt: DateTime.now(),
          );
          await store.saveMetadata(stillDirtyMeta);
          if (_disposed) return;
          _updateState(SyncState.DIRTY);
          _scheduleSync();
          return;
        }

        // Success
        final cleanMeta = LocalProjectSyncMetadata(
          projectId: projectId,
          baseVersionId: newVersion.id, // we adopt the new version ID
          syncState: SyncState.CLEAN,
          dirty: false,
          lastSyncedAt: DateTime.now(),
        );
        await store.saveMetadata(cleanMeta);
        if (_disposed) return;
        _updateState(SyncState.CLEAN);
      } on ConflictException {
        if (_disposed) return;
        await _updateMetaState(meta, SyncState.CONFLICT);
        _updateState(SyncState.CONFLICT);
      } on AuthenticationExpiredException {
        if (_disposed) return;
        await _updateMetaState(meta, SyncState.AUTH_BLOCKED);
        _updateState(SyncState.AUTH_BLOCKED);
      } on RateLimitedException {
        if (_disposed) return;
        await _updateMetaState(meta, SyncState.DIRTY);
        _updateState(SyncState.DIRTY);
      } on NetworkUnavailableException {
        if (_disposed) return;
        await _updateMetaState(meta, SyncState.OFFLINE);
        _updateState(SyncState.OFFLINE);
      } catch (e) {
        if (_disposed) return;
        await _updateMetaState(meta, SyncState.ERROR);
        _updateState(SyncState.ERROR);
      }
    } finally {
      _isSyncing = false;
    }
  }

  Future<void> _updateMetaState(LocalProjectSyncMetadata meta, SyncState newState) async {
    if (_disposed) return;
    final newMeta = meta.copyWith(syncState: newState);
    await store.saveMetadata(newMeta);
  }

  /// Handle conflict resolution: User chooses to keep local.
  /// Must fetch latest server version and use that as the expected base.
  Future<void> resolveConflictKeepLocal(String latestServerCurrentVersionId) async {
    if (_disposed) return;
    final meta = await store.getMetadata(projectId);
    if (_disposed || meta == null) return;

    // We adopt the latest server version as our base, 
    // and mark as DIRTY to trigger a new sync.
    final newMeta = meta.copyWith(
      baseVersionId: latestServerCurrentVersionId,
      syncState: SyncState.DIRTY,
      dirty: true,
    );
    await store.saveMetadata(newMeta);
    if (_disposed) return;
    _updateState(SyncState.DIRTY);
    
    _scheduleSync();
  }

  /// Handle conflict resolution: User chooses to discard local changes and keep server.
  Future<void> resolveConflictKeepServer(MandapLayout serverLayout, String serverCurrentVersionId) async {
    if (_disposed) return;
    // Overwrite local layout and clear dirty flag
    await store.saveLayout(projectId, serverLayout);
    if (_disposed) return;
    final newMeta = LocalProjectSyncMetadata(
      projectId: projectId,
      baseVersionId: serverCurrentVersionId,
      syncState: SyncState.CLEAN,
      dirty: false,
    );
    await store.saveMetadata(newMeta);
    if (_disposed) return;
    _updateState(SyncState.CLEAN);
  }
}
