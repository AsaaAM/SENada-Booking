import '../models/catalog_item_model.dart';

/// Utilitas logika perhitungan bisnis untuk transaksi & katalog SENada.
/// Dibuat sebagai fungsi murni (pure functions) agar mudah diuji melalui unit test.
class BookingCalculator {
  /// Menghitung subtotal sewa berdasarkan tarif per jam/sesi dan durasi.
  static double calculateSubtotal({
    required double hargaPerJam,
    required int durasiJam,
  }) {
    if (hargaPerJam < 0 || durasiJam <= 0) return 0.0;
    return hargaPerJam * durasiJam;
  }

  /// Menghitung nominal potongan diskon persentase (0 - 100%).
  static double calculatePercentageDiscount({
    required double subtotal,
    required double diskonPersen,
  }) {
    if (subtotal <= 0 || diskonPersen <= 0) return 0.0;
    final clampedPercent = diskonPersen > 100 ? 100.0 : diskonPersen;
    return subtotal * (clampedPercent / 100.0);
  }

  /// Menghitung total akhir pembayaran setelah potongan diskon (tidak pernah negatif).
  static double calculateFinalTotal({
    required double subtotal,
    double discountAmount = 0.0,
  }) {
    final result = subtotal - discountAmount;
    return result < 0 ? 0.0 : result;
  }

  /// Menghitung Poin Nada yang diperoleh dari total pembayaran (Rp 10.000 = 1 poin).
  static int calculatePoinNada(double finalTotal) {
    if (finalTotal <= 0) return 0;
    return (finalTotal / 10000).floor();
  }

  /// Menyaring daftar katalog berdasarkan kategori dan kata kunci pencarian.
  static List<CatalogItem> filterCatalogItems({
    required List<CatalogItem> items,
    String category = 'Semua',
    String searchQuery = '',
  }) {
    final query = searchQuery.trim().toLowerCase();
    return items.where((item) {
      final matchCategory = category == 'Semua' || item.kategori == category;
      final matchQuery = query.isEmpty ||
          item.nama.toLowerCase().contains(query) ||
          item.merk.toLowerCase().contains(query) ||
          item.kategori.toLowerCase().contains(query) ||
          item.deskripsi.toLowerCase().contains(query);
      return matchCategory && matchQuery;
    }).toList();
  }
}
