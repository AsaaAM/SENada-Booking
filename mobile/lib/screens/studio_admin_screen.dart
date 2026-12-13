import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:intl/intl.dart';
import 'package:dio/dio.dart';
import 'dart:developer' as developer;
import '../providers/auth_provider.dart';
import '../services/api_service.dart';
import '../theme/app_theme.dart';

class StudioAdminScreen extends StatefulWidget {
  const StudioAdminScreen({super.key});

  @override
  State<StudioAdminScreen> createState() => _StudioAdminScreenState();
}

class _StudioAdminScreenState extends State<StudioAdminScreen> {
  final ApiService _api = ApiService();
  final TextEditingController _searchCtrl = TextEditingController();
  final NumberFormat _currencyFmt = NumberFormat.currency(locale: 'id_ID', symbol: 'Rp', decimalDigits: 0);

  bool _isLoading = true;
  Map<String, dynamic>? _studio;
  Map<String, dynamic> _stats = {};
  List<dynamic> _bookings = [];
  List<dynamic> _rooms = [];
  List<dynamic> _reviews = [];

  String _searchQuery = '';
  String _statusFilter = 'Semua';

  @override
  void initState() {
    super.initState();
    _fetchDashboard();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  String _formatRupiah(dynamic raw) {
    final val = double.tryParse(raw?.toString() ?? '0') ?? 0;
    return _currencyFmt.format(val);
  }

  Future<void> _fetchDashboard() async {
    if (!mounted) return;
    setState(() => _isLoading = true);
    try {
      final res = await _api.dio.get('/studio-admin/dashboard');
      if (res.statusCode == 200 && res.data['success'] == true) {
        final data = res.data['data'] ?? {};
        if (mounted) {
          setState(() {
            _studio = data['studio'] != null ? Map<String, dynamic>.from(data['studio']) : null;
            _stats = data['stats'] != null ? Map<String, dynamic>.from(data['stats']) : {};
            _bookings = (data['bookings'] as List?) ?? [];
            _rooms = (data['rooms'] as List?) ?? [];
            _reviews = (data['reviews'] as List?) ?? [];
            _isLoading = false;
          });
        }
      } else {
        if (mounted) setState(() => _isLoading = false);
      }
    } catch (e) {
      developer.log('Failed to load studio admin dashboard', error: e);
      if (mounted) {
        setState(() => _isLoading = false);
        String msg = 'Gagal memuat data admin studio';
        if (e is DioException && e.response?.data is Map) {
          msg = e.response?.data['message']?.toString() ?? msg;
        }
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(msg), backgroundColor: Colors.red),
        );
      }
    }
  }

  Future<void> _handleBookingAction(int bookingId, String action, String title, String desc) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.bold)),
        content: Text(desc),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Batal')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: action == 'approve' ? Colors.green : Colors.red,
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(action == 'approve' ? 'Ya, Konfirmasi Lunas' : 'Ya, Tolak'),
          ),
        ],
      ),
    );

    if (confirmed != true) return;

    try {
      final res = await _api.dio.put('/studio-admin/bookings/$bookingId/$action');
      if (res.statusCode == 200 && res.data['success'] == true) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(res.data['message'] ?? 'Status pesanan berhasil diperbarui'),
              backgroundColor: action == 'approve' ? Colors.green : Colors.orange.shade800,
            ),
          );
        }
        await _fetchDashboard();
      }
    } catch (e) {
      if (mounted) {
        String msg = 'Gagal memproses pesanan';
        if (e is DioException && e.response?.data is Map) {
          msg = e.response?.data['message']?.toString() ?? msg;
        }
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(msg), backgroundColor: Colors.red),
        );
      }
    }
  }

  Future<void> _toggleRoomStatus(Map<String, dynamic> room, bool isAvailable) async {
    final newStatus = isAvailable ? 'Tersedia' : 'Maintenance';
    try {
      final res = await _api.dio.put('/studio-admin/rooms/${room['id']}', data: {
        'status': newStatus,
      });
      if (res.statusCode == 200 && res.data['success'] == true) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text('${room['nama_room']} diubah menjadi $newStatus'),
              backgroundColor: isAvailable ? Colors.green : Colors.orange.shade800,
              duration: const Duration(seconds: 2),
            ),
          );
        }
        await _fetchDashboard();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Gagal mengubah status ruangan'), backgroundColor: Colors.red),
        );
      }
    }
  }

  Future<void> _deleteRoom(Map<String, dynamic> room) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Hapus Ruangan?'),
        content: Text('Apakah Anda yakin ingin menghapus "${room['nama_room']}"?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Batal')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: Colors.red, foregroundColor: Colors.white),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Hapus'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;

    try {
      final res = await _api.dio.delete('/studio-admin/rooms/${room['id']}');
      if (res.statusCode == 200 && res.data['success'] == true) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Ruangan berhasil dihapus'), backgroundColor: Colors.green),
          );
        }
        await _fetchDashboard();
      }
    } catch (e) {
      if (mounted) {
        String msg = 'Gagal menghapus ruangan';
        if (e is DioException && e.response?.data is Map) {
          msg = e.response?.data['message']?.toString() ?? msg;
        }
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(msg), backgroundColor: Colors.red),
        );
      }
    }
  }

  void _showRoomFormSheet({Map<String, dynamic>? room}) {
    final bool isEdit = room != null;
    final namaCtrl = TextEditingController(text: room?['nama_room']?.toString() ?? '');
    final descCtrl = TextEditingController(text: room?['deskripsi']?.toString() ?? '');
    final capCtrl = TextEditingController(text: (room?['kapasitas'] ?? 5).toString());
    final hargaCtrl = TextEditingController(
      text: room != null
          ? room['harga_per_jam'].toString().replaceAll(RegExp(r'\.00$'), '')
          : (_studio?['harga_per_jam']?.toString().replaceAll(RegExp(r'\.00$'), '') ?? '100000'),
    );
    String selectedType = room?['tipe_room']?.toString() ?? 'Reguler';
    if (!['Reguler', 'Deluxe', 'Recording', 'VIP'].contains(selectedType)) {
      selectedType = 'Reguler';
    }
    String selectedStatus = room?['status']?.toString() ?? 'Tersedia';
    bool isSaving = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setModalState) => Container(
          padding: EdgeInsets.only(
            left: 24,
            right: 24,
            top: 20,
            bottom: MediaQuery.of(ctx).viewInsets.bottom + 24,
          ),
          decoration: const BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
          ),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Center(
                  child: Container(
                    width: 44,
                    height: 4,
                    decoration: BoxDecoration(color: Colors.grey[300], borderRadius: BorderRadius.circular(10)),
                  ),
                ),
                const SizedBox(height: 16),
                Text(
                  isEdit ? 'Edit Ruangan (Room)' : 'Tambah Ruangan Baru',
                  style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 16),
                TextField(
                  controller: namaCtrl,
                  decoration: InputDecoration(
                    labelText: 'Nama Ruangan (contoh: Room 6 - Akustik)',
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: selectedType,
                  decoration: InputDecoration(
                    labelText: 'Tipe Ruangan',
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  items: ['Reguler', 'Deluxe', 'Recording', 'VIP']
                      .map((t) => DropdownMenuItem(value: t, child: Text(t)))
                      .toList(),
                  onChanged: (val) {
                    if (val != null) setModalState(() => selectedType = val);
                  },
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: capCtrl,
                        keyboardType: TextInputType.number,
                        decoration: InputDecoration(
                          labelText: 'Kapasitas (orang)',
                          border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: TextField(
                        controller: hargaCtrl,
                        keyboardType: TextInputType.number,
                        decoration: InputDecoration(
                          labelText: 'Harga / Jam (Rp)',
                          border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: descCtrl,
                  maxLines: 2,
                  decoration: InputDecoration(
                    labelText: 'Deskripsi / Perlengkapan Room',
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: selectedStatus,
                  decoration: InputDecoration(
                    labelText: 'Status Ketersediaan',
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  items: ['Tersedia', 'Maintenance']
                      .map((s) => DropdownMenuItem(value: s, child: Text(s)))
                      .toList(),
                  onChanged: (val) {
                    if (val != null) setModalState(() => selectedStatus = val);
                  },
                ),
                const SizedBox(height: 20),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton(
                    onPressed: isSaving
                        ? null
                        : () async {
                            final messenger = ScaffoldMessenger.of(this.context);
                            final navigator = Navigator.of(ctx);
                            if (namaCtrl.text.trim().isEmpty || hargaCtrl.text.trim().isEmpty) {
                              messenger.showSnackBar(
                                const SnackBar(content: Text('Nama ruangan dan harga wajib diisi')),
                              );
                              return;
                            }
                            setModalState(() => isSaving = true);
                            try {
                              final payload = {
                                'nama_room': namaCtrl.text.trim(),
                                'tipe_room': selectedType,
                                'kapasitas': int.tryParse(capCtrl.text.trim()) ?? 5,
                                'harga_per_jam': double.tryParse(hargaCtrl.text.trim()) ?? 100000,
                                'deskripsi': descCtrl.text.trim(),
                                'status': selectedStatus,
                              };
                              final res = isEdit
                                  ? await _api.dio.put('/studio-admin/rooms/${room['id']}', data: payload)
                                  : await _api.dio.post('/studio-admin/rooms', data: payload);

                              if (res.statusCode == 200 || res.statusCode == 201) {
                                navigator.pop();
                                await _fetchDashboard();
                                messenger.showSnackBar(
                                  SnackBar(
                                    content: Text(isEdit ? 'Ruangan berhasil diperbarui!' : 'Ruangan berhasil ditambahkan!'),
                                    backgroundColor: Colors.green,
                                  ),
                                );
                              } else {
                                setModalState(() => isSaving = false);
                              }
                            } catch (e) {
                              setModalState(() => isSaving = false);
                              messenger.showSnackBar(
                                SnackBar(content: Text('Gagal menyimpan ruangan: $e'), backgroundColor: Colors.red),
                              );
                            }
                          },
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppTheme.primaryColor,
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    child: isSaving
                        ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                        : Text(isEdit ? 'Simpan Perubahan' : 'Tambah Ruangan', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _showBookingDetailSheet(Map<String, dynamic> b) {
    final kode = b['kode_transaksi']?.toString() ?? 'SND-${b['id']}';
    final category = b['kategori']?.toString() ?? b['status_pembayaran']?.toString() ?? '-';
    final rawDate = (b['tanggal_booking_str'] ?? b['tanggal_booking']?.toString() ?? '');
    final dateStr = rawDate.length >= 10 ? rawDate.substring(0, 10) : rawDate;
    final rawStart = b['jam_mulai']?.toString() ?? '00:00';
    final jamMulai = rawStart.length >= 5 ? rawStart.substring(0, 5) : rawStart;
    final rawEnd = b['jam_selesai']?.toString() ?? '';
    final jamSelesai = rawEnd.length >= 5 ? rawEnd.substring(0, 5) : '';
    final bool isPending = b['status_pembayaran'] == 'Menunggu Konfirmasi';

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(24),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Center(
                child: Container(
                  width: 44,
                  height: 4,
                  decoration: BoxDecoration(color: Colors.grey[300], borderRadius: BorderRadius.circular(10)),
                ),
              ),
              const SizedBox(height: 16),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text('Detail Pemesanan', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
                  _buildStatusBadge(category),
                ],
              ),
              const SizedBox(height: 14),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(color: Colors.grey.shade100, borderRadius: BorderRadius.circular(12)),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('Kode Transaksi', style: TextStyle(fontSize: 11, color: Colors.grey)),
                        Text(kode, style: const TextStyle(fontFamily: 'monospace', fontWeight: FontWeight.bold, fontSize: 16)),
                      ],
                    ),
                    IconButton(
                      icon: const Icon(Icons.copy_rounded, color: AppTheme.primaryColor),
                      onPressed: () {
                        Clipboard.setData(ClipboardData(text: kode));
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(content: Text('Kode transaksi disalin!'), duration: Duration(seconds: 1)),
                        );
                      },
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),
              _buildDetailRow('Ruangan (Room)', b['nama_room']?.toString() ?? '-'),
              _buildDetailRow('Pemesan', b['nama_lengkap']?.toString() ?? '-'),
              if ((b['email']?.toString() ?? '').isNotEmpty) _buildDetailRow('Email', b['email'].toString()),
              if ((b['no_hp']?.toString() ?? '').isNotEmpty) _buildDetailRow('No. HP', b['no_hp'].toString()),
              _buildDetailRow('Jadwal', '$dateStr | $jamMulai${jamSelesai.isNotEmpty ? ' - $jamSelesai' : ''} (${b['durasi']} jam)'),
              _buildDetailRow('Metode Bayar', b['metode_pembayaran']?.toString() ?? '-'),
              _buildDetailRow('Status Bayar', b['status_pembayaran']?.toString() ?? '-'),
              if ((b['promo_kode']?.toString() ?? '').isNotEmpty)
                _buildDetailRow('Kupon Promo', '${b['promo_kode']} (-${_formatRupiah(b['diskon_nominal'])})'),
              _buildDetailRow('Total Bayar', _formatRupiah(b['total_harga'])),
              if ((b['user_rating'] as num?) != null) ...[
                _buildDetailRow('Rating User', '${b['user_rating']}/5 ★'),
                if ((b['user_review']?.toString() ?? '').isNotEmpty)
                  _buildDetailRow('Ulasan User', b['user_review'].toString()),
              ],
              const SizedBox(height: 18),
              if (isPending) ...[
                Row(
                  children: [
                    Expanded(
                      child: ElevatedButton.icon(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: Colors.green,
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(vertical: 12),
                        ),
                        onPressed: () {
                          Navigator.pop(ctx);
                          _handleBookingAction(
                            b['id'],
                            'approve',
                            'Konfirmasi Pembayaran Lunas',
                            'Konfirmasi pembayaran sebesar ${_formatRupiah(b['total_harga'])} dari ${b['nama_lengkap']} sebagai Lunas?',
                          );
                        },
                        icon: const Icon(Icons.check_circle_outline, size: 18),
                        label: const Text('Konfirmasi Lunas'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(
                          foregroundColor: Colors.red,
                          side: const BorderSide(color: Colors.red),
                          padding: const EdgeInsets.symmetric(vertical: 12),
                        ),
                        onPressed: () {
                          Navigator.pop(ctx);
                          _handleBookingAction(
                            b['id'],
                            'reject',
                            'Tolak Pemesanan',
                            'Tolak pesanan $kode? Jadwal ruangan akan dikembalikan menjadi Tersedia.',
                          );
                        },
                        icon: const Icon(Icons.cancel_outlined, size: 18),
                        label: const Text('Tolak'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
              ],
              SizedBox(
                width: double.infinity,
                child: OutlinedButton(
                  onPressed: () => Navigator.pop(ctx),
                  child: const Text('Tutup'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildDetailRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(width: 115, child: Text(label, style: TextStyle(color: Colors.grey.shade600, fontSize: 13))),
          const Text(': ', style: TextStyle(color: Colors.grey)),
          Expanded(child: Text(value, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13))),
        ],
      ),
    );
  }

  Widget _buildStatusBadge(String category) {
    Color color = Colors.grey;
    String label = category;
    if (category == 'Menunggu Konfirmasi') {
      color = Colors.orange.shade800;
      label = 'Menunggu';
    } else if (category == 'Berlangsung') {
      color = Colors.green;
    } else if (category == 'Selesai') {
      color = Colors.teal;
    } else if (category == 'Dibatalkan') {
      color = Colors.red;
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        label,
        style: TextStyle(color: color, fontSize: 11, fontWeight: FontWeight.bold),
      ),
    );
  }

  Widget _buildStatCard(String label, String value, IconData icon, Color color) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.08),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: color.withValues(alpha: 0.2)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(icon, size: 16, color: color),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    label,
                    style: TextStyle(fontSize: 11, color: Colors.grey.shade700, fontWeight: FontWeight.w600),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              value,
              style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold, color: color),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildBookingsTab() {
    if (_isLoading) return const Center(child: CircularProgressIndicator());

    final q = _searchQuery.trim().toLowerCase();
    final filtered = _bookings.where((raw) {
      final b = Map<String, dynamic>.from(raw);
      final cat = b['kategori']?.toString() ?? '';
      if (_statusFilter == 'Menunggu' && cat != 'Menunggu Konfirmasi') return false;
      if (_statusFilter != 'Semua' && _statusFilter != 'Menunggu' && cat != _statusFilter) return false;

      if (q.isNotEmpty) {
        final kode = (b['kode_transaksi']?.toString() ?? '').toLowerCase();
        final user = (b['nama_lengkap']?.toString() ?? '').toLowerCase();
        final room = (b['nama_room']?.toString() ?? '').toLowerCase();
        return kode.contains(q) || user.contains(q) || room.contains(q);
      }
      return true;
    }).toList();

    return RefreshIndicator(
      onRefresh: _fetchDashboard,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          // Stats Grid
          Row(
            children: [
              _buildStatCard('Menunggu ACC', '${_stats['pending_count'] ?? 0}', Icons.hourglass_top_rounded, Colors.orange.shade800),
              const SizedBox(width: 10),
              _buildStatCard('Sesi Aktif', '${_stats['active_count'] ?? 0}', Icons.play_circle_outline, Colors.green.shade700),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              _buildStatCard('Pendapatan Lunas', _formatRupiah(_stats['total_revenue'] ?? 0), Icons.payments_outlined, AppTheme.primaryColor),
              const SizedBox(width: 10),
              _buildStatCard('Rating Studio', '⭐ ${_studio?['rating'] ?? '-'} (${_stats['total_reviews'] ?? 0})', Icons.star_rounded, Colors.amber.shade800),
            ],
          ),
          const SizedBox(height: 14),

          // Search Bar
          TextField(
            controller: _searchCtrl,
            onChanged: (val) => setState(() => _searchQuery = val),
            decoration: InputDecoration(
              hintText: 'Cari kode transaksi, pemesan, atau room...',
              hintStyle: const TextStyle(fontSize: 13),
              prefixIcon: const Icon(Icons.search, size: 20),
              suffixIcon: _searchQuery.isNotEmpty
                  ? IconButton(
                      icon: const Icon(Icons.clear, size: 18),
                      onPressed: () {
                        _searchCtrl.clear();
                        setState(() => _searchQuery = '');
                      },
                    )
                  : null,
              filled: true,
              fillColor: Colors.white,
              contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: Colors.grey.shade300)),
              enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: Colors.grey.shade300)),
            ),
          ),
          const SizedBox(height: 10),

          // Filter Chips
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: ['Semua', 'Menunggu', 'Berlangsung', 'Selesai', 'Dibatalkan'].map((status) {
                final isSelected = _statusFilter == status;
                return Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: ChoiceChip(
                    label: Text(status),
                    selected: isSelected,
                    onSelected: (_) => setState(() => _statusFilter = status),
                    selectedColor: AppTheme.primaryColor,
                    labelStyle: TextStyle(
                      color: isSelected ? Colors.white : Colors.black87,
                      fontSize: 12,
                      fontWeight: isSelected ? FontWeight.bold : FontWeight.normal,
                    ),
                  ),
                );
              }).toList(),
            ),
          ),
          const SizedBox(height: 12),

          if (filtered.isEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 48),
              child: Center(
                child: Column(
                  children: [
                    Icon(Icons.inbox_outlined, size: 52, color: Colors.grey.shade400),
                    const SizedBox(height: 8),
                    Text('Belum ada pesanan di kategori ini', style: TextStyle(color: Colors.grey.shade600)),
                  ],
                ),
              ),
            )
          else
            ...filtered.map((raw) {
              final b = Map<String, dynamic>.from(raw);
              final kode = b['kode_transaksi']?.toString() ?? 'SND-${b['id']}';
              final category = b['kategori']?.toString() ?? '';
              final bool isPending = b['status_pembayaran'] == 'Menunggu Konfirmasi';
              final rawDate = (b['tanggal_booking_str'] ?? b['tanggal_booking']?.toString() ?? '');
              final dateStr = rawDate.length >= 10 ? rawDate.substring(0, 10) : rawDate;
              final rawStart = b['jam_mulai']?.toString() ?? '00:00';
              final jamMulai = rawStart.length >= 5 ? rawStart.substring(0, 5) : rawStart;

              return Card(
                margin: const EdgeInsets.only(bottom: 12),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14),
                  side: isPending ? BorderSide(color: Colors.orange.shade300, width: 1.3) : BorderSide.none,
                ),
                child: InkWell(
                  borderRadius: BorderRadius.circular(14),
                  onTap: () => _showBookingDetailSheet(b),
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                              decoration: BoxDecoration(
                                color: AppTheme.primaryColor.withValues(alpha: 0.08),
                                borderRadius: BorderRadius.circular(6),
                              ),
                              child: Text(
                                kode,
                                style: const TextStyle(
                                  fontFamily: 'monospace',
                                  fontSize: 12,
                                  fontWeight: FontWeight.bold,
                                  color: AppTheme.primaryColor,
                                ),
                              ),
                            ),
                            _buildStatusBadge(category),
                          ],
                        ),
                        const SizedBox(height: 8),
                        Text(
                          b['nama_room']?.toString() ?? 'Room Studio',
                          style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                        ),
                        const SizedBox(height: 4),
                        Text('Pemesan: ${b['nama_lengkap'] ?? '-'}', style: const TextStyle(fontSize: 13)),
                        Text(
                          'Jadwal: $dateStr | $jamMulai (${b['durasi']} jam)',
                          style: TextStyle(fontSize: 13, color: Colors.grey.shade700),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          'Total: ${_formatRupiah(b['total_harga'])} • ${b['metode_pembayaran'] ?? '-'}',
                          style: const TextStyle(fontWeight: FontWeight.bold, color: AppTheme.primaryColor, fontSize: 13),
                        ),
                        if (isPending) ...[
                          const SizedBox(height: 12),
                          Row(
                            children: [
                              Expanded(
                                child: ElevatedButton.icon(
                                  style: ElevatedButton.styleFrom(
                                    backgroundColor: Colors.green,
                                    foregroundColor: Colors.white,
                                    padding: const EdgeInsets.symmetric(vertical: 10),
                                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                                  ),
                                  onPressed: () => _handleBookingAction(
                                    b['id'],
                                    'approve',
                                    'Konfirmasi Lunas',
                                    'Konfirmasi pembayaran sebesar ${_formatRupiah(b['total_harga'])} dari ${b['nama_lengkap']} sebagai Lunas?',
                                  ),
                                  icon: const Icon(Icons.check_circle_outline, size: 16),
                                  label: const Text('Konfirmasi Lunas', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                                ),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: OutlinedButton.icon(
                                  style: OutlinedButton.styleFrom(
                                    foregroundColor: Colors.red,
                                    side: const BorderSide(color: Colors.red),
                                    padding: const EdgeInsets.symmetric(vertical: 10),
                                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                                  ),
                                  onPressed: () => _handleBookingAction(
                                    b['id'],
                                    'reject',
                                    'Tolak Pesanan',
                                    'Tolak pesanan $kode? Jadwal ruangan akan kembali Tersedia.',
                                  ),
                                  icon: const Icon(Icons.cancel_outlined, size: 16),
                                  label: const Text('Tolak', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              );
            }),
        ],
      ),
    );
  }

  Widget _buildRoomsTab() {
    if (_isLoading) return const Center(child: CircularProgressIndicator());

    return RefreshIndicator(
      onRefresh: _fetchDashboard,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                colors: [AppTheme.primaryColor, AppTheme.primaryColor.withValues(alpha: 0.8)],
              ),
              borderRadius: BorderRadius.circular(16),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Kelola Ruangan Studio',
                      style: TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.bold),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      '${_stats['available_rooms'] ?? 0} Tersedia dari ${_rooms.length} Ruangan',
                      style: const TextStyle(color: Colors.white70, fontSize: 12),
                    ),
                  ],
                ),
                ElevatedButton.icon(
                  onPressed: () => _showRoomFormSheet(),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: Colors.white,
                    foregroundColor: AppTheme.primaryColor,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                  icon: const Icon(Icons.add, size: 18),
                  label: const Text('Room', style: TextStyle(fontWeight: FontWeight.bold)),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          ..._rooms.map((raw) {
            final r = Map<String, dynamic>.from(raw);
            final bool isAvail = r['status'] == 'Tersedia';
            return Card(
              margin: const EdgeInsets.only(bottom: 12),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                r['nama_room']?.toString() ?? 'Room',
                                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                              ),
                              const SizedBox(height: 3),
                              Text(
                                '${r['tipe_room'] ?? 'Reguler'} • Kapasitas ${r['kapasitas'] ?? 5} orang',
                                style: const TextStyle(fontSize: 12, color: AppTheme.textSecondaryColor),
                              ),
                            ],
                          ),
                        ),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Switch(
                              value: isAvail,
                              activeThumbColor: Colors.green,
                              onChanged: (val) => _toggleRoomStatus(r, val),
                            ),
                            Text(
                              isAvail ? 'Tersedia' : 'Maintenance',
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.bold,
                                color: isAvail ? Colors.green.shade700 : Colors.red.shade700,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                    if ((r['deskripsi']?.toString() ?? '').isNotEmpty) ...[
                      const SizedBox(height: 6),
                      Text(r['deskripsi'].toString(), style: TextStyle(fontSize: 12, color: Colors.grey.shade700)),
                    ],
                    const SizedBox(height: 10),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          '${_formatRupiah(r['harga_per_jam'])} /jam',
                          style: const TextStyle(fontWeight: FontWeight.bold, color: AppTheme.primaryColor, fontSize: 14),
                        ),
                        Row(
                          children: [
                            OutlinedButton.icon(
                              onPressed: () => _showRoomFormSheet(room: r),
                              icon: const Icon(Icons.edit_outlined, size: 15),
                              label: const Text('Edit', style: TextStyle(fontSize: 12)),
                              style: OutlinedButton.styleFrom(
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                              ),
                            ),
                            const SizedBox(width: 8),
                            OutlinedButton.icon(
                              onPressed: () => _deleteRoom(r),
                              icon: const Icon(Icons.delete_outline, size: 15, color: Colors.red),
                              label: const Text('Hapus', style: TextStyle(fontSize: 12, color: Colors.red)),
                              style: OutlinedButton.styleFrom(
                                side: const BorderSide(color: Colors.red),
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            );
          }),
        ],
      ),
    );
  }

  Widget _buildStudioInfoTab() {
    if (_isLoading) return const Center(child: CircularProgressIndicator());
    if (_studio == null) return const Center(child: Text('Data studio tidak ditemukan'));

    final fullUrl = ApiService.getFullImageUrl(_studio!['foto_url']?.toString());
    final List facilities = (_studio!['fasilitas'] as List?) ?? [];
    final jamBuka = (_studio!['jam_buka']?.toString() ?? '09:00').substring(0, 5);
    final jamTutup = (_studio!['jam_tutup']?.toString() ?? '22:00').substring(0, 5);

    return RefreshIndicator(
      onRefresh: _fetchDashboard,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      ClipRRect(
                        borderRadius: BorderRadius.circular(12),
                        child: Container(
                          width: 72,
                          height: 72,
                          color: Colors.grey.shade200,
                          child: fullUrl.isNotEmpty
                              ? Image.network(
                                  fullUrl,
                                  fit: BoxFit.cover,
                                  errorBuilder: (_, __, ___) => const Icon(Icons.music_note, color: AppTheme.primaryColor),
                                )
                              : const Icon(Icons.music_note, color: AppTheme.primaryColor),
                        ),
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              _studio!['nama_studio']?.toString() ?? '',
                              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 18),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              _studio!['lokasi']?.toString() ?? '-',
                              style: const TextStyle(fontSize: 12, color: AppTheme.textSecondaryColor),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              'Jam Buka: $jamBuka - $jamTutup WIB • ⭐ ${_studio!['rating']}',
                              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: AppTheme.primaryColor),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Text(_studio!['deskripsi']?.toString() ?? '-', style: TextStyle(fontSize: 13, color: Colors.grey.shade700)),
                  if (facilities.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: facilities
                          .map((f) => Chip(
                                label: Text(f.toString(), style: const TextStyle(fontSize: 11)),
                                visualDensity: VisualDensity.compact,
                              ))
                          .toList(),
                    ),
                  ],
                  const SizedBox(height: 14),
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton.icon(
                      onPressed: () async {
                        final result = await Navigator.pushNamed(
                          context,
                          '/admin-studio-form',
                          arguments: _studio,
                        );
                        if (result == true) {
                          _fetchDashboard();
                        }
                      },
                      icon: const Icon(Icons.edit_outlined, size: 18, color: Colors.white),
                      label: const Text('Edit Info & Foto Studio', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppTheme.primaryColor,
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 18),
          Text(
            'Ulasan & Rating Pelanggan (${_reviews.length})',
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 10),
          if (_reviews.isEmpty)
            Card(
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Center(
                  child: Text('Belum ada ulasan dari pelanggan untuk studio ini.', style: TextStyle(color: Colors.grey.shade600)),
                ),
              ),
            )
          else
            ..._reviews.map((raw) {
              final rv = Map<String, dynamic>.from(raw);
              final rating = (rv['user_rating'] as num?)?.toInt() ?? 5;
              return Card(
                margin: const EdgeInsets.only(bottom: 10),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(rv['nama_lengkap']?.toString() ?? 'User', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14)),
                          Row(
                            children: List.generate(
                              5,
                              (i) => Icon(
                                i < rating ? Icons.star_rounded : Icons.star_border_rounded,
                                size: 16,
                                color: Colors.amber.shade700,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 3),
                      Text(
                        '${rv['nama_room'] ?? '-'} • ${rv['tanggal_booking'] ?? ''}',
                        style: const TextStyle(fontSize: 11, color: AppTheme.textSecondaryColor),
                      ),
                      if ((rv['user_review']?.toString() ?? '').isNotEmpty) ...[
                        const SizedBox(height: 6),
                        Text('"${rv['user_review']}"', style: const TextStyle(fontSize: 13)),
                      ],
                    ],
                  ),
                ),
              );
            }),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = Provider.of<AuthProvider>(context);
    final studioTitle = _studio?['nama_studio']?.toString() ?? auth.studioName ?? 'Admin Studio';

    return DefaultTabController(
      length: 3,
      child: Scaffold(
        backgroundColor: const Color(0xFFF6F7FB),
        appBar: AppBar(
          title: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(studioTitle, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold), overflow: TextOverflow.ellipsis),
              const Text('Admin Studio', style: TextStyle(fontSize: 11, color: Colors.white70)),
            ],
          ),
          backgroundColor: AppTheme.primaryColor,
          foregroundColor: Colors.white,
          actions: [
            IconButton(
              icon: const Icon(Icons.refresh_rounded),
              tooltip: 'Muat Ulang',
              onPressed: _fetchDashboard,
            ),
            IconButton(
              icon: const Icon(Icons.logout),
              tooltip: 'Keluar',
              onPressed: () async {
                await Provider.of<AuthProvider>(context, listen: false).logout();
                if (context.mounted) {
                  Navigator.pushReplacementNamed(context, '/login');
                }
              },
            ),
          ],
          bottom: const TabBar(
            labelColor: Colors.white,
            unselectedLabelColor: Colors.white70,
            indicatorColor: Colors.white,
            tabs: [
              Tab(text: 'Pesanan'),
              Tab(text: 'Kelola Room'),
              Tab(text: 'Profil Studio'),
            ],
          ),
        ),
        body: TabBarView(
          children: [
            _buildBookingsTab(),
            _buildRoomsTab(),
            _buildStudioInfoTab(),
          ],
        ),
      ),
    );
  }
}
