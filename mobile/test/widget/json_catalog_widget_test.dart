import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:senada_mobile/screens/json_catalog_screen.dart';
import 'package:senada_mobile/services/catalog_service.dart';

void main() {
  tearDown(() {
    rootBundle.clear();
  });

  Widget buildTestableScreen({CatalogLoadMode initialMode = CatalogLoadMode.normal}) {
    return MaterialApp(
      home: JsonCatalogScreen(
        catalogService: const CatalogService(simulatedDelay: Duration(milliseconds: 50)),
        initialMode: initialMode,
      ),
    );
  }

  group('Widget Test - Halaman Katalog JSON & Detail Produk', () {
    testWidgets('WT-1: Menampilkan loading lalu memuat 10 item katalog dari asset JSON', (tester) async {
      // Arrange & Act
      await tester.pumpWidget(buildTestableScreen());

      // Assert loading state
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      expect(find.text('Memuat katalog dari aset JSON...'), findsOneWidget);

      // Act: tunggu proses asinkron FutureBuilder selesai
      await tester.pumpAndSettle();

      // Assert data tampil
      expect(find.text('Katalog Alat & Paket'), findsOneWidget);
      expect(find.text('Menampilkan 10 dari 10 item'), findsOneWidget);
      expect(find.text('Fender Player Stratocaster'), findsOneWidget);
    });

    testWidgets('WT-2: Pencarian dan filter kategori menyaring item serta tombol reset bekerja', (tester) async {
      // Arrange
      await tester.pumpWidget(buildTestableScreen());
      await tester.pumpAndSettle();

      // Act: ketik kata kunci 'Fender'
      await tester.enterText(find.byKey(const ValueKey('catalog_search_field')), 'Fender');
      await tester.pump();

      // Assert: hanya 2 produk Fender tampil
      expect(find.text('Menampilkan 2 dari 10 item'), findsOneWidget);
      expect(find.text('Fender Player Stratocaster'), findsOneWidget);
      expect(find.text('Fender Player Jazz Bass'), findsOneWidget);

      // Act: masukkan kata kunci yang tidak ada
      await tester.enterText(find.byKey(const ValueKey('catalog_search_field')), 'TidakAdaProdukXYZ');
      await tester.pump();

      // Assert: tampil empty filter state dan tombol reset
      expect(find.text('Item Tidak Ditemukan'), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey('btn_reset_filter')));
      await tester.pump();

      // Assert: kembali menampilkan 10 item
      expect(find.text('Menampilkan 10 dari 10 item'), findsOneWidget);
    });

    testWidgets('WT-3: Mengetuk kartu produk membuka detail lengkap dan tombol Tutup Detail menutupnya', (tester) async {
      // Arrange
      await tester.pumpWidget(buildTestableScreen());
      await tester.pumpAndSettle();

      // Act: tap kartu pertama (EQ-001)
      await tester.tap(find.byKey(const ValueKey('catalog_item_EQ-001')));
      await tester.pumpAndSettle();

      // Assert: modal detail tampil lengkap dengan spesifikasi
      expect(find.text('Tarif Sewa'), findsOneWidget);
      expect(find.text('Spesifikasi & Kelengkapan'), findsOneWidget);
      expect(find.text('Body: Alder Gloss Polyester'), findsOneWidget);

      // Act: tutup detail
      await tester.tap(find.byKey(const ValueKey('btn_close_detail')));
      await tester.pumpAndSettle();

      // Assert: modal detail sudah tertutup
      expect(find.text('Spesifikasi & Kelengkapan'), findsNothing);
    });

    testWidgets('WT-4: Menangani kondisi Data Kosong dan pemulihan lewat tombol Muat Ulang Data', (tester) async {
      // Arrange & Act
      await tester.pumpWidget(buildTestableScreen(initialMode: CatalogLoadMode.simulateEmpty));
      await tester.pumpAndSettle();

      // Assert empty state
      expect(find.text('Data Katalog Kosong'), findsOneWidget);
      expect(find.byKey(const ValueKey('btn_reload_empty')), findsOneWidget);

      // Act: muat ulang ke mode normal
      await tester.tap(find.byKey(const ValueKey('btn_reload_empty')));
      await tester.pumpAndSettle();

      // Assert data pulih
      expect(find.text('Menampilkan 10 dari 10 item'), findsOneWidget);
    });

    testWidgets('WT-5: Menangani kondisi Error Pemuatan dan pemulihan lewat tombol Coba Lagi', (tester) async {
      // Arrange & Act
      await tester.pumpWidget(buildTestableScreen(initialMode: CatalogLoadMode.simulateError));
      await tester.pumpAndSettle();

      // Assert error state
      expect(find.text('Gagal Memuat Data Katalog'), findsOneWidget);
      expect(find.byKey(const ValueKey('btn_retry_error')), findsOneWidget);

      // Act: coba lagi
      await tester.tap(find.byKey(const ValueKey('btn_retry_error')));
      await tester.pumpAndSettle();

      // Assert data pulih
      expect(find.text('Menampilkan 10 dari 10 item'), findsOneWidget);
    });
  });
}
