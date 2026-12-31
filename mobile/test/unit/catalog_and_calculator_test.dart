import 'package:flutter_test/flutter_test.dart';
import 'package:senada_mobile/models/catalog_item_model.dart';
import 'package:senada_mobile/utils/booking_calculator.dart';

void main() {
  group('Unit Test - Model CatalogItem (fromJson & toJson)', () {
    test('UT-1: fromJson mengurai seluruh field JSON valid dengan akurat', () {
      // Arrange
      final Map<String, dynamic> sampleJson = {
        'id': 'EQ-001',
        'nama': 'Fender Player Stratocaster',
        'kategori': 'Gitar & Bass',
        'merk': 'Fender',
        'harga_sewa': 45000,
        'satuan': 'sesi',
        'rating': 4.9,
        'stok': 4,
        'tersedia': true,
        'icon': 'guitar',
        'deskripsi': 'Gitar elektrik klasik dengan 3 pickup single-coil.',
        'spesifikasi': ['Body: Alder', 'Neck: Maple Modern C'],
      };

      // Act
      final item = CatalogItem.fromJson(sampleJson);

      // Assert
      expect(item.id, 'EQ-001');
      expect(item.nama, 'Fender Player Stratocaster');
      expect(item.kategori, 'Gitar & Bass');
      expect(item.merk, 'Fender');
      expect(item.hargaSewa, 45000.0);
      expect(item.satuan, 'sesi');
      expect(item.rating, 4.9);
      expect(item.stok, 4);
      expect(item.tersedia, isTrue);
      expect(item.spesifikasi.length, 2);
    });

    test('UT-2: fromJson menangani field hilang dan angka bertipe string dengan aman', () {
      // Arrange
      final Map<String, dynamic> incompleteJson = {
        'id': 'EQ-099',
        'harga_sewa': '75000',
        'rating': '4.7',
        'stok': '3',
      };

      // Act
      final item = CatalogItem.fromJson(incompleteJson);

      // Assert
      expect(item.id, 'EQ-099');
      expect(item.nama, 'Tanpa Nama');
      expect(item.kategori, 'Umum');
      expect(item.hargaSewa, 75000.0);
      expect(item.rating, 4.7);
      expect(item.stok, 3);
      expect(item.tersedia, isTrue);
      expect(item.spesifikasi, isEmpty);
    });

    test('UT-3: toJson menghasilkan Map konsisten dan lolos round-trip fromJson', () {
      // Arrange
      const original = CatalogItem(
        id: 'EQ-006',
        nama: 'Neumann TLM 103 Condenser Mic',
        kategori: 'Audio & Mic',
        merk: 'Neumann',
        hargaSewa: 90000,
        satuan: 'sesi',
        rating: 5.0,
        stok: 2,
        tersedia: true,
        icon: 'mic',
        deskripsi: 'Mikrofon kondensor diafragma besar kelas studio.',
        spesifikasi: ['Polar Pattern: Cardioid', 'Self-Noise: 7 dB-A'],
      );

      // Act
      final jsonMap = original.toJson();
      final reconstructed = CatalogItem.fromJson(jsonMap);

      // Assert
      expect(jsonMap['id'], 'EQ-006');
      expect(jsonMap['harga_sewa'], 90000.0);
      expect(reconstructed.id, original.id);
      expect(reconstructed.nama, original.nama);
      expect(reconstructed.hargaSewa, original.hargaSewa);
      expect(reconstructed.spesifikasi, equals(original.spesifikasi));
    });
  });

  group('Unit Test - Logika Perhitungan & Filter (BookingCalculator)', () {
    test('UT-4: calculateSubtotal menghitung tarif x durasi dan menangani nilai non-positif', () {
      // Arrange & Act
      final normalSubtotal = BookingCalculator.calculateSubtotal(hargaPerJam: 120000, durasiJam: 2);
      final zeroDuration = BookingCalculator.calculateSubtotal(hargaPerJam: 120000, durasiJam: 0);
      final negativePrice = BookingCalculator.calculateSubtotal(hargaPerJam: -50000, durasiJam: 2);

      // Assert
      expect(normalSubtotal, 240000.0);
      expect(zeroDuration, 0.0);
      expect(negativePrice, 0.0);
    });

    test('UT-5: calculatePercentageDiscount menghitung diskon 25% dan membatasi maksimum 100%', () {
      // Arrange & Act
      final diskon25 = BookingCalculator.calculatePercentageDiscount(subtotal: 200000, diskonPersen: 25);
      final diskonOver = BookingCalculator.calculatePercentageDiscount(subtotal: 200000, diskonPersen: 150);

      // Assert
      expect(diskon25, 50000.0);
      expect(diskonOver, 200000.0);
    });

    test('UT-6: calculateFinalTotal menghitung total bayar akhir dan tidak bernilai negatif', () {
      // Arrange & Act
      final finalNormal = BookingCalculator.calculateFinalTotal(subtotal: 240000, discountAmount: 60000);
      final finalClamped = BookingCalculator.calculateFinalTotal(subtotal: 100000, discountAmount: 150000);

      // Assert
      expect(finalNormal, 180000.0);
      expect(finalClamped, 0.0);
    });

    test('UT-7: calculatePoinNada menghitung 1 poin setiap kelipatan Rp 10.000', () {
      // Arrange & Act
      final poin1 = BookingCalculator.calculatePoinNada(245000);
      final poin2 = BookingCalculator.calculatePoinNada(9999);
      final poin3 = BookingCalculator.calculatePoinNada(0);

      // Assert
      expect(poin1, 24);
      expect(poin2, 0);
      expect(poin3, 0);
    });

    test('UT-8: filterCatalogItems menyaring daftar berdasarkan kategori dan kata kunci', () {
      // Arrange
      const sampleItems = [
        CatalogItem(
          id: 'EQ-001',
          nama: 'Fender Player Stratocaster',
          kategori: 'Gitar & Bass',
          merk: 'Fender',
          hargaSewa: 45000,
          satuan: 'sesi',
          rating: 4.9,
          stok: 4,
          tersedia: true,
          icon: 'guitar',
          deskripsi: 'Gitar elektrik',
          spesifikasi: [],
        ),
        CatalogItem(
          id: 'EQ-006',
          nama: 'Neumann TLM 103 Condenser Mic',
          kategori: 'Audio & Mic',
          merk: 'Neumann',
          hargaSewa: 90000,
          satuan: 'sesi',
          rating: 5.0,
          stok: 2,
          tersedia: true,
          icon: 'mic',
          deskripsi: 'Mikrofon kondensor',
          spesifikasi: [],
        ),
      ];

      // Act
      final byCategory = BookingCalculator.filterCatalogItems(
        items: sampleItems,
        category: 'Audio & Mic',
      );
      final bySearch = BookingCalculator.filterCatalogItems(
        items: sampleItems,
        searchQuery: 'fender',
      );

      // Assert
      expect(byCategory.length, 1);
      expect(byCategory.first.id, 'EQ-006');
      expect(bySearch.length, 1);
      expect(bySearch.first.id, 'EQ-001');
    });
  });
}
