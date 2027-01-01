import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:senada_mobile/screens/json_catalog_screen.dart';
import 'package:senada_mobile/theme/app_theme.dart';

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  group('Integration Test - Alur Pengguna Katalog ke Detail Produk', () {
    testWidgets('IT-1: Pengguna membuka katalog, mencari produk, membuka detail, lalu kembali', (tester) async {
      // Arrange: jalankan aplikasi langsung pada alur katalog JSON
      await tester.pumpWidget(
        MaterialApp(
          title: 'SENada Integration Test',
          theme: AppTheme.lightTheme,
          initialRoute: '/json-catalog',
          routes: {
            '/json-catalog': (context) => const JsonCatalogScreen(),
          },
        ),
      );

      // Tunggu pembacaan asinkron file asset JSON selesai
      await tester.pumpAndSettle();
      expect(find.text('Katalog Alat & Paket'), findsOneWidget);
      expect(find.text('Menampilkan 10 dari 10 item'), findsOneWidget);

      // Act 1: pengguna mencari produk "Neumann"
      await tester.enterText(find.byKey(const ValueKey('catalog_search_field')), 'Neumann');
      await tester.pumpAndSettle();

      // Assert 1: hasil pencarian tersaring menjadi 1 produk
      expect(find.text('Menampilkan 1 dari 10 item'), findsOneWidget);
      expect(find.text('Neumann TLM 103 Condenser Mic'), findsOneWidget);

      // Act 2: pengguna mengetuk produk untuk melihat halaman detail
      await tester.tap(find.byKey(const ValueKey('catalog_item_EQ-006')));
      await tester.pumpAndSettle();

      // Assert 2: informasi detail produk & spesifikasi tampil lengkap
      expect(find.text('Tarif Sewa'), findsOneWidget);
      expect(find.text('Spesifikasi & Kelengkapan'), findsOneWidget);
      expect(find.text('Polar Pattern: Cardioid'), findsOneWidget);
      expect(find.text('Self-Noise: 7 dB-A (Ultra Low Noise)'), findsOneWidget);

      // Act 3: pengguna menutup detail untuk kembali ke daftar katalog
      await tester.tap(find.byKey(const ValueKey('btn_close_detail')));
      await tester.pumpAndSettle();

      // Assert 3: kembali berada di halaman katalog
      expect(find.text('Spesifikasi & Kelengkapan'), findsNothing);
      expect(find.text('Katalog Alat & Paket'), findsOneWidget);
    });
  });
}
