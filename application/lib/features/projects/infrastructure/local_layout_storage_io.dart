import 'dart:io';
import 'package:path_provider/path_provider.dart';

String _safeFileId(String projectId) {
  final cleaned = projectId.replaceAll(RegExp(r'[^a-zA-Z0-9_-]'), '_');
  return cleaned.isEmpty ? 'default' : cleaned;
}

Future<Directory?> _getLayoutsDir({bool create = false}) async {
  try {
    final docsDir = await getApplicationDocumentsDirectory();
    final layoutsDir = Directory('${docsDir.path}${Platform.pathSeparator}mandap_layouts');
    if (create && !await layoutsDir.exists()) {
      await layoutsDir.create(recursive: true);
    }
    return layoutsDir;
  } catch (_) {
    return null;
  }
}

Future<String?> readLayoutFile(String projectId) async {
  try {
    final dir = await _getLayoutsDir();
    if (dir == null) return null;
    final file = File('${dir.path}${Platform.pathSeparator}${_safeFileId(projectId)}.json');
    if (!await file.exists()) return null;
    return await file.readAsString();
  } catch (_) {
    return null;
  }
}

Future<bool> writeLayoutFile(String projectId, String jsonContent) async {
  try {
    final dir = await _getLayoutsDir(create: true);
    if (dir == null) return false;
    final targetPath = '${dir.path}${Platform.pathSeparator}${_safeFileId(projectId)}.json';
    final tmpFile = File('$targetPath.tmp');
    await tmpFile.writeAsString(jsonContent, flush: true);
    await tmpFile.rename(targetPath);
    return true;
  } catch (_) {
    return false;
  }
}

Future<void> deleteLayoutFile(String projectId) async {
  try {
    final dir = await _getLayoutsDir();
    if (dir == null) return;
    final file = File('${dir.path}${Platform.pathSeparator}${_safeFileId(projectId)}.json');
    if (await file.exists()) {
      await file.delete();
    }
  } catch (_) {}
}

Future<void> deleteAllLayoutFiles() async {
  try {
    final dir = await _getLayoutsDir();
    if (dir == null || !await dir.exists()) return;
    await for (final entity in dir.list()) {
      if (entity is File &&
          (entity.path.endsWith('.json') || entity.path.endsWith('.json.tmp'))) {
        try {
          await entity.delete();
        } catch (_) {}
      }
    }
  } catch (_) {}
}

Future<List<String>> listLayoutFileIds() async {
  try {
    final dir = await _getLayoutsDir();
    if (dir == null || !await dir.exists()) return const [];
    final ids = <String>[];
    await for (final entity in dir.list()) {
      if (entity is File && entity.path.endsWith('.json')) {
        final name = entity.uri.pathSegments.isNotEmpty ? entity.uri.pathSegments.last : '';
        if (name.endsWith('.json') && name.length > 5) {
          ids.add(name.substring(0, name.length - 5));
        }
      }
    }
    return ids;
  } catch (_) {
    return const [];
  }
}
