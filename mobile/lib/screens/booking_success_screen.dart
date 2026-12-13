import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../theme/app_theme.dart';

class BookingSuccessScreen extends StatelessWidget {
  final int? poinEarned;
  final String? kodeTransaksi;

  const BookingSuccessScreen({super.key, this.poinEarned, this.kodeTransaksi});

  @override
  Widget build(BuildContext context) {
    final args = ModalRoute.of(context)?.settings.arguments;
    final int? resolvedPoin = poinEarned ??
        (args is Map ? (args['poinEarned'] as num?)?.toInt() : (args is int ? args : null));
    final String? resolvedKode = kodeTransaksi ??
        (args is Map ? args['kodeTransaksi']?.toString() : null);
    final String? resolvedRoom = args is Map ? args['namaRoom']?.toString() : null;

    return Scaffold(
      backgroundColor: Colors.white,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24.0),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Icon(Icons.check_circle, size: 90, color: Colors.green),
              const SizedBox(height: 20),
              Text(
                'Pesanan Berhasil Dibuat!',
                style: Theme.of(context).textTheme.titleLarge?.copyWith(fontSize: 24, fontWeight: FontWeight.bold),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 12),
              Text(
                'Pesanan Anda${resolvedRoom != null && resolvedRoom.isNotEmpty ? ' ($resolvedRoom)' : ''} sedang menunggu konfirmasi pembayaran oleh Admin Studio. Pantau statusnya di tab Riwayat.',
                style: const TextStyle(color: AppTheme.textSecondaryColor, fontSize: 14),
                textAlign: TextAlign.center,
              ),
              if (resolvedKode != null && resolvedKode.isNotEmpty) ...[
                const SizedBox(height: 20),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                  decoration: BoxDecoration(
                    color: AppTheme.primaryColor.withValues(alpha: 0.06),
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: AppTheme.primaryColor.withValues(alpha: 0.25)),
                  ),
                  child: Column(
                    children: [
                      const Text(
                        'Kode Transaksi Unik',
                        style: TextStyle(fontSize: 12, color: AppTheme.textSecondaryColor, fontWeight: FontWeight.w600),
                      ),
                      const SizedBox(height: 6),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Text(
                            resolvedKode,
                            style: const TextStyle(
                              fontFamily: 'monospace',
                              fontSize: 18,
                              fontWeight: FontWeight.bold,
                              letterSpacing: 1.2,
                              color: AppTheme.primaryColor,
                            ),
                          ),
                          const SizedBox(width: 8),
                          IconButton(
                            icon: const Icon(Icons.copy_rounded, size: 18, color: AppTheme.primaryColor),
                            tooltip: 'Salin Kode Transaksi',
                            onPressed: () {
                              Clipboard.setData(ClipboardData(text: resolvedKode));
                              ScaffoldMessenger.of(context).showSnackBar(
                                const SnackBar(content: Text('Kode transaksi disalin!')),
                              );
                            },
                          ),
                        ],
                      ),
                      const Text(
                        'Simpan kode ini sebagai bukti pembayaran atau keperluan komplain.',
                        style: TextStyle(fontSize: 11, color: AppTheme.textSecondaryColor),
                        textAlign: TextAlign.center,
                      ),
                    ],
                  ),
                ),
              ],
              if (resolvedPoin != null && resolvedPoin > 0) ...[
                const SizedBox(height: 24),
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      colors: [Colors.amber.shade50, Colors.orange.shade50],
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                    ),
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: Colors.orange.shade200),
                  ),
                  child: Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: Colors.orange.shade500,
                          shape: BoxShape.circle,
                        ),
                        child: const Icon(Icons.stars_rounded, color: Colors.white, size: 24),
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Estimasi +$resolvedPoin Poin Nada',
                              style: TextStyle(
                                fontWeight: FontWeight.bold,
                                fontSize: 15,
                                color: Colors.orange.shade900,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              'Poin otomatis ditambahkan setelah pembayaran dikonfirmasi Lunas oleh Admin Studio.',
                              style: TextStyle(fontSize: 12, color: Colors.orange.shade800),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ],
              const SizedBox(height: 36),
              ElevatedButton(
                onPressed: () {
                  Navigator.pop(context); // Go back to Home
                },
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppTheme.primaryColor,
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                ),
                child: const Text('Selesai', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Colors.white)),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
