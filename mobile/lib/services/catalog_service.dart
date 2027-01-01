import 'dart:convert';
import 'package:flutter/services.dart' show rootBundle;
import '../models/catalog_item_model.dart';

enum CatalogLoadMode {
  normal,
  simulateEmpty,
  simulateError,
}

class CatalogService {
  static const String defaultAssetPath = 'assets/data/equipment_catalog.json';
  final Duration simulatedDelay;

  const CatalogService({
    this.simulatedDelay = const Duration(milliseconds: 250),
  });

  /// Memuat daftar item katalog secara asinkron dari file JSON di folder assets.
  Future<List<CatalogItem>> loadCatalog({
    String assetPath = defaultAssetPath,
    CatalogLoadMode mode = CatalogLoadMode.normal,
  }) async {
    // Simulasi jeda pembacaan asinkron singkat agar state loading FutureBuilder terlihat halus
    if (simulatedDelay > Duration.zero) {
      await Future.delayed(simulatedDelay);
    }

    if (mode == CatalogLoadMode.simulateEmpty) {
      return [];
    }
    if (mode == CatalogLoadMode.simulateError) {
      throw Exception(
        'Simulasi gagal memuat file asset JSON (file tidak ditemukan atau format JSON rusak).',
      );
    }

    try {
      final String jsonString = await rootBundle.loadString(assetPath, cache: false);
      final dynamic decoded = jsonDecode(jsonString);

      if (decoded is! List) {
        throw const FormatException('Format JSON katalog tidak valid (harus berupa array).');
      }

      return decoded
          .whereType<Map<String, dynamic>>()
          .map((item) => CatalogItem.fromJson(item))
          .toList();
    } on FormatException catch (e) {
      throw Exception('Gagal mengurai struktur JSON: ${e.message}');
    } catch (e) {
      throw Exception('Gagal memuat data katalog dari asset "$assetPath": $e');
    }
  }
}
