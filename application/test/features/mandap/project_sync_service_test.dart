import 'dart:async';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mandap/core/errors/api_exceptions.dart';
import 'package:mandap/features/mandap/domain/entities/mandap_layout.dart';
import 'package:mandap/features/projects/application/project_sync_service.dart';
import 'package:mandap/features/projects/domain/project_version.dart';
import 'package:mandap/features/projects/domain/sync_state.dart';
import 'package:mandap/features/projects/infrastructure/local_project_store.dart';
import 'package:mandap/features/projects/infrastructure/project_version_repository.dart';

class _MockVersionRepo extends Mock implements ProjectVersionRepository {}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late LocalProjectStore store;
  late _MockVersionRepo versionRepo;
  late ProjectSyncService syncService;

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    store = LocalProjectStore();
    versionRepo = _MockVersionRepo();
    syncService = ProjectSyncService(
      organizationId: 'org_1',
      projectId: 'proj_1',
      store: store,
      versionRepo: versionRepo,
    );
  });

  tearDown(() {
    syncService.dispose();
  });

  test('onLayoutModified persists locally and sets SyncState.DIRTY', () async {
    const layout = MandapLayout(nodes: {}, edges: {});
    await syncService.onLayoutModified(layout, 'ver_1');

    expect(syncService.syncState.value, SyncState.DIRTY);
    final meta = await store.getMetadata('proj_1');
    expect(meta?.dirty, isTrue);
    expect(meta?.baseVersionId, 'ver_1');
  });

  test('saveNow uploads new version and transitions to SyncState.CLEAN', () async {
    const layout = MandapLayout(nodes: {}, edges: {});
    when(
      () => versionRepo.createVersion(
        'org_1',
        'proj_1',
        layoutData: any(named: 'layoutData'),
        expectedCurrentVersionId: 'ver_1',
      ),
    ).thenAnswer(
      (_) async => ProjectVersion(
        id: 'ver_2',
        projectId: 'proj_1',
        versionNumber: 2,
        createdAt: DateTime.now(),
      ),
    );

    await syncService.onLayoutModified(layout, 'ver_1');
    await syncService.saveNow();

    expect(syncService.syncState.value, SyncState.CLEAN);
    final meta = await store.getMetadata('proj_1');
    expect(meta?.dirty, isFalse);
    expect(meta?.baseVersionId, 'ver_2');
  });

  test('ConflictException transitions SyncState to CONFLICT', () async {
    const layout = MandapLayout(nodes: {}, edges: {});
    when(
      () => versionRepo.createVersion(
        'org_1',
        'proj_1',
        layoutData: any(named: 'layoutData'),
        expectedCurrentVersionId: 'ver_1',
      ),
    ).thenThrow(ConflictException('Version mismatch'));

    await syncService.onLayoutModified(layout, 'ver_1');
    await syncService.saveNow();

    expect(syncService.syncState.value, SyncState.CONFLICT);
    final meta = await store.getMetadata('proj_1');
    expect(meta?.syncState, SyncState.CONFLICT);
  });

  test('dispose during async operations does not throw use-after-dispose', () async {
    const layout = MandapLayout(nodes: {}, edges: {});
    final pendingFuture = syncService.onLayoutModified(layout, 'ver_1');
    syncService.dispose();
    await expectLater(pendingFuture, completes);
    await expectLater(syncService.saveNow(), completes);
  });

  test('dispose during in-flight createVersion prevents clean metadata writeback', () async {
    const layout = MandapLayout(nodes: {}, edges: {});
    final completer = Completer<ProjectVersion>();
    when(
      () => versionRepo.createVersion(
        'org_1',
        'proj_1',
        layoutData: any(named: 'layoutData'),
        expectedCurrentVersionId: 'ver_1',
      ),
    ).thenAnswer((_) => completer.future);

    await syncService.onLayoutModified(layout, 'ver_1');
    final saveFuture = syncService.saveNow();
    await Future<void>.delayed(Duration.zero);

    syncService.dispose();
    completer.complete(
      ProjectVersion(
        id: 'ver_2',
        projectId: 'proj_1',
        versionNumber: 2,
        createdAt: DateTime.now(),
      ),
    );
    await saveFuture;

    final meta = await store.getMetadata('proj_1');
    expect(meta?.baseVersionId, isNot('ver_2'));
  });

  test('concurrent saveNow calls coalesce without duplicate createVersion requests', () async {
    const layout = MandapLayout(nodes: {}, edges: {});
    final completer = Completer<ProjectVersion>();
    when(
      () => versionRepo.createVersion(
        'org_1',
        'proj_1',
        layoutData: any(named: 'layoutData'),
        expectedCurrentVersionId: 'ver_1',
      ),
    ).thenAnswer((_) => completer.future);

    await syncService.onLayoutModified(layout, 'ver_1');
    final firstSave = syncService.saveNow();
    final secondSave = syncService.saveNow();
    await Future<void>.delayed(Duration.zero);

    completer.complete(
      ProjectVersion(
        id: 'ver_2',
        projectId: 'proj_1',
        versionNumber: 2,
        createdAt: DateTime.now(),
      ),
    );
    await Future.wait([firstSave, secondSave]);

    verify(
      () => versionRepo.createVersion(
        'org_1',
        'proj_1',
        layoutData: any(named: 'layoutData'),
        expectedCurrentVersionId: 'ver_1',
      ),
    ).called(1);
  });
}
