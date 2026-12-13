import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../models/catalog_item_model.dart';
import '../services/catalog_service.dart';
import '../theme/app_theme.dart';
import '../utils/booking_calculator.dart';

class JsonCatalogScreen extends StatefulWidget {
  final CatalogService? catalogService;
  final CatalogLoadMode initialMode;

  const JsonCatalogScreen({
    super.key,
    this.catalogService,
    this.initialMode = CatalogLoadMode.normal,
  });

  @override
  State<JsonCatalogScreen> createState() => _JsonCatalogScreenState();
}

class _JsonCatalogScreenState extends State<JsonCatalogScreen> {
  late final CatalogService _catalogService;
  final TextEditingController _searchController = TextEditingController();
  final NumberFormat _currencyFormatter = NumberFormat.currency(
    locale: 'id_ID',
    symbol: 'Rp',
    decimalDigits: 0,
  );

  late Future<List<CatalogItem>> _catalogFuture;
  late CatalogLoadMode _loadMode;
  String _selectedCategory = 'Semua';
  String _searchQuery = '';

  @override
  void initState() {
    super.initState();
    _catalogService = widget.catalogService ?? const CatalogService();
    _loadMode = widget.initialMode;
    _catalogFuture = _catalogService.loadCatalog(mode: _loadMode);
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  void _reloadCatalog({CatalogLoadMode? mode}) {
    setState(() {
      if (mode != null) {
        _loadMode = mode;
      }
      _catalogFuture = _catalogService.loadCatalog(mode: _loadMode);
    });
  }

  IconData _resolveItemIcon(String key) {
    switch (key) {
      case 'guitar':
      case 'bass':
        return Icons.music_note_rounded;
      case 'amp':
        return Icons.speaker_rounded;
      case 'drum':
        return Icons.album_rounded;
      case 'keyboard':
        return Icons.piano_rounded;
      case 'mic':
        return Icons.mic_rounded;
      case 'interface':
        return Icons.graphic_eq_rounded;
      case 'mixer':
        return Icons.tune_rounded;
      case 'podcast':
        return Icons.podcasts_rounded;
      case 'package':
      default:
        return Icons.inventory_2_rounded;
    }
  }

  void _showItemDetailSheet(CatalogItem item) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => Container(
        padding: const EdgeInsets.fromLTRB(24, 16, 24, 28),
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
                  width: 40,
                  height: 4,
                  decoration: BoxDecoration(
                    color: Colors.grey.shade300,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              const SizedBox(height: 18),
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    width: 56,
                    height: 56,
                    decoration: BoxDecoration(
                      color: AppTheme.primaryColor.withValues(alpha: 0.1),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Icon(_resolveItemIcon(item.icon), color: AppTheme.primaryColor, size: 30),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          item.nama,
                          style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          '${item.merk} • ${item.kategori} • ID: ${item.id}',
                          style: const TextStyle(fontSize: 12, color: AppTheme.textSecondaryColor),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: Colors.grey.shade50,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: Colors.grey.shade200),
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('Tarif Sewa', style: TextStyle(fontSize: 11, color: AppTheme.textSecondaryColor)),
                        const SizedBox(height: 2),
                        Text(
                          '${_currencyFormatter.format(item.hargaSewa)} / ${item.satuan}',
                          style: const TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.bold,
                            color: AppTheme.primaryColor,
                          ),
                        ),
                      ],
                    ),
                    Row(
                      children: [
                        Icon(Icons.star_rounded, color: Colors.amber.shade700, size: 18),
                        const SizedBox(width: 4),
                        Text(
                          item.rating.toStringAsFixed(1),
                          style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                        ),
                        const SizedBox(width: 12),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                          decoration: BoxDecoration(
                            color: item.tersedia
                                ? Colors.green.withValues(alpha: 0.12)
                                : Colors.red.withValues(alpha: 0.12),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Text(
                            item.tersedia ? 'Stok: ${item.stok}' : 'Kosong',
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.bold,
                              color: item.tersedia ? Colors.green.shade700 : Colors.red.shade700,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              const Text('Deskripsi', style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold)),
              const SizedBox(height: 6),
              Text(
                item.deskripsi,
                style: TextStyle(fontSize: 13, color: Colors.grey.shade700, height: 1.45),
              ),
              if (item.spesifikasi.isNotEmpty) ...[
                const SizedBox(height: 16),
                const Text('Spesifikasi & Kelengkapan', style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold)),
                const SizedBox(height: 8),
                ...item.spesifikasi.map(
                  (spec) => Padding(
                    padding: const EdgeInsets.only(bottom: 6),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Icon(Icons.check_circle_outline, size: 16, color: AppTheme.primaryColor),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(spec, style: const TextStyle(fontSize: 13)),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
              const SizedBox(height: 18),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  key: const ValueKey('btn_close_detail'),
                  onPressed: () => Navigator.pop(ctx),
                  child: const Text('Tutup Detail'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildErrorState(Object? error) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: Colors.red.withValues(alpha: 0.1),
                shape: BoxShape.circle,
              ),
              child: const Icon(Icons.error_outline_rounded, size: 48, color: Colors.red),
            ),
            const SizedBox(height: 16),
            const Text(
              'Gagal Memuat Data Katalog',
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 8),
            Text(
              error?.toString().replaceFirst('Exception: ', '') ?? 'Terjadi kesalahan saat membaca file JSON.',
              style: const TextStyle(fontSize: 13, color: AppTheme.textSecondaryColor),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 20),
            ElevatedButton.icon(
              key: const ValueKey('btn_retry_error'),
              onPressed: () => _reloadCatalog(mode: CatalogLoadMode.normal),
              icon: const Icon(Icons.refresh_rounded, color: Colors.white),
              label: const Text('Coba Lagi'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildEmptyState({bool isFiltered = false}) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: AppTheme.primaryColor.withValues(alpha: 0.1),
                shape: BoxShape.circle,
              ),
              child: const Icon(Icons.inventory_2_outlined, size: 48, color: AppTheme.primaryColor),
            ),
            const SizedBox(height: 16),
            Text(
              isFiltered ? 'Item Tidak Ditemukan' : 'Data Katalog Kosong',
              style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 8),
            Text(
              isFiltered
                  ? 'Tidak ada peralatan yang cocok dengan kata kunci atau kategori yang dipilih.'
                  : 'Belum ada item katalog yang tersedia pada file JSON saat ini.',
              style: const TextStyle(fontSize: 13, color: AppTheme.textSecondaryColor),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 20),
            ElevatedButton.icon(
              key: ValueKey(isFiltered ? 'btn_reset_filter' : 'btn_reload_empty'),
              onPressed: () {
                if (isFiltered) {
                  setState(() {
                    _searchQuery = '';
                    _selectedCategory = 'Semua';
                    _searchController.clear();
                  });
                } else {
                  _reloadCatalog(mode: CatalogLoadMode.normal);
                }
              },
              icon: Icon(isFiltered ? Icons.filter_alt_off_rounded : Icons.refresh_rounded, color: Colors.white),
              label: Text(isFiltered ? 'Reset Pencarian' : 'Muat Ulang Data'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Katalog Alat & Paket'),
        actions: [
          PopupMenuButton<CatalogLoadMode>(
            tooltip: 'Simulasi Pengujian State',
            icon: const Icon(Icons.science_outlined),
            onSelected: (mode) => _reloadCatalog(mode: mode),
            itemBuilder: (_) => [
              const PopupMenuItem(
                value: CatalogLoadMode.normal,
                child: Row(
                  children: [
                    Icon(Icons.check_circle_outline, size: 18, color: Colors.green),
                    SizedBox(width: 8),
                    Text('Normal (Asset JSON)'),
                  ],
                ),
              ),
              const PopupMenuItem(
                value: CatalogLoadMode.simulateEmpty,
                child: Row(
                  children: [
                    Icon(Icons.inbox_outlined, size: 18, color: Colors.orange),
                    SizedBox(width: 8),
                    Text('Uji Data Kosong'),
                  ],
                ),
              ),
              const PopupMenuItem(
                value: CatalogLoadMode.simulateError,
                child: Row(
                  children: [
                    Icon(Icons.error_outline, size: 18, color: Colors.red),
                    SizedBox(width: 8),
                    Text('Uji Error Pemuatan'),
                  ],
                ),
              ),
            ],
          ),
        ],
      ),
      body: FutureBuilder<List<CatalogItem>>(
        future: _catalogFuture,
        builder: (context, snapshot) {
          // 1. Kondisi Loading (Asinkron)
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  CircularProgressIndicator(),
                  SizedBox(height: 14),
                  Text(
                    'Memuat katalog dari aset JSON...',
                    style: TextStyle(color: AppTheme.textSecondaryColor, fontSize: 13),
                  ),
                ],
              ),
            );
          }

          // 2. Kondisi Kesalahan Pemuatan
          if (snapshot.hasError) {
            return _buildErrorState(snapshot.error);
          }

          // 3. Kondisi Data Kosong
          final items = snapshot.data ?? [];
          if (items.isEmpty) {
            return _buildEmptyState(isFiltered: false);
          }

          // 4. Kondisi Data Berhasil Dimuat
          final categories = <String>{'Semua', ...items.map((e) => e.kategori)}.toList();
          final filteredItems = BookingCalculator.filterCatalogItems(
            items: items,
            category: _selectedCategory,
            searchQuery: _searchQuery,
          );

          return Column(
            children: [
              // Header Pencarian & Info Sumber JSON
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    TextField(
                      key: const ValueKey('catalog_search_field'),
                      controller: _searchController,
                      onChanged: (value) => setState(() => _searchQuery = value),
                      decoration: InputDecoration(
                        hintText: 'Cari alat musik, merk, atau paket...',
                        prefixIcon: const Icon(Icons.search),
                        suffixIcon: _searchQuery.isNotEmpty
                            ? IconButton(
                                icon: const Icon(Icons.close, size: 18),
                                onPressed: () {
                                  _searchController.clear();
                                  setState(() => _searchQuery = '');
                                },
                              )
                            : null,
                        filled: true,
                        fillColor: Colors.grey.shade100,
                        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(12),
                          borderSide: BorderSide.none,
                        ),
                      ),
                    ),
                    const SizedBox(height: 10),
                    SizedBox(
                      height: 36,
                      child: ListView.separated(
                        scrollDirection: Axis.horizontal,
                        itemCount: categories.length,
                        separatorBuilder: (_, __) => const SizedBox(width: 8),
                        itemBuilder: (context, index) {
                          final cat = categories[index];
                          final isSelected = _selectedCategory == cat;
                          return ChoiceChip(
                            label: Text(cat),
                            selected: isSelected,
                            onSelected: (_) => setState(() => _selectedCategory = cat),
                            selectedColor: AppTheme.primaryColor,
                            labelStyle: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              color: isSelected ? Colors.white : AppTheme.textPrimaryColor,
                            ),
                            backgroundColor: Colors.grey.shade100,
                            side: BorderSide.none,
                            showCheckmark: false,
                          );
                        },
                      ),
                    ),
                    const SizedBox(height: 8),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          'Menampilkan ${filteredItems.length} dari ${items.length} item',
                          style: const TextStyle(fontSize: 12, color: AppTheme.textSecondaryColor),
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(
                            color: AppTheme.primaryColor.withValues(alpha: 0.1),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: const Text(
                            'Asset JSON • FutureBuilder',
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.bold,
                              color: AppTheme.primaryColor,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              Expanded(
                child: filteredItems.isEmpty
                    ? _buildEmptyState(isFiltered: true)
                    : RefreshIndicator(
                        onRefresh: () async => _reloadCatalog(mode: CatalogLoadMode.normal),
                        child: ListView.separated(
                          padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                          itemCount: filteredItems.length,
                          separatorBuilder: (_, __) => const SizedBox(height: 10),
                          itemBuilder: (context, index) {
                            final item = filteredItems[index];
                            return Card(
                              elevation: 1,
                              shadowColor: Colors.black.withValues(alpha: 0.06),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(14),
                                side: BorderSide(color: Colors.grey.shade200),
                              ),
                              child: InkWell(
                                key: ValueKey('catalog_item_${item.id}'),
                                borderRadius: BorderRadius.circular(14),
                                onTap: () => _showItemDetailSheet(item),
                                child: Padding(
                                  padding: const EdgeInsets.all(14),
                                  child: Row(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Container(
                                        width: 54,
                                        height: 54,
                                        decoration: BoxDecoration(
                                          color: AppTheme.primaryColor.withValues(alpha: 0.1),
                                          borderRadius: BorderRadius.circular(12),
                                        ),
                                        child: Icon(
                                          _resolveItemIcon(item.icon),
                                          color: AppTheme.primaryColor,
                                          size: 26,
                                        ),
                                      ),
                                      const SizedBox(width: 12),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Row(
                                              children: [
                                                Expanded(
                                                  child: Text(
                                                    item.nama,
                                                    style: const TextStyle(
                                                      fontWeight: FontWeight.bold,
                                                      fontSize: 14,
                                                    ),
                                                    maxLines: 1,
                                                    overflow: TextOverflow.ellipsis,
                                                  ),
                                                ),
                                                const SizedBox(width: 6),
                                                Icon(Icons.star_rounded, size: 15, color: Colors.amber.shade700),
                                                const SizedBox(width: 2),
                                                Text(
                                                  item.rating.toStringAsFixed(1),
                                                  style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                                                ),
                                              ],
                                            ),
                                            const SizedBox(height: 3),
                                            Text(
                                              '${item.merk} • ${item.kategori}',
                                              style: const TextStyle(
                                                fontSize: 11,
                                                color: AppTheme.textSecondaryColor,
                                              ),
                                            ),
                                            const SizedBox(height: 6),
                                            Text(
                                              item.deskripsi,
                                              style: TextStyle(fontSize: 12, color: Colors.grey.shade700),
                                              maxLines: 2,
                                              overflow: TextOverflow.ellipsis,
                                            ),
                                            const SizedBox(height: 8),
                                            Row(
                                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                              children: [
                                                Text(
                                                  '${_currencyFormatter.format(item.hargaSewa)} / ${item.satuan}',
                                                  style: const TextStyle(
                                                    fontSize: 13,
                                                    fontWeight: FontWeight.bold,
                                                    color: AppTheme.primaryColor,
                                                  ),
                                                ),
                                                Text(
                                                  'Stok: ${item.stok}',
                                                  style: TextStyle(
                                                    fontSize: 11,
                                                    fontWeight: FontWeight.w600,
                                                    color: Colors.green.shade700,
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ],
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            );
                          },
                        ),
                      ),
              ),
            ],
          );
        },
      ),
    );
  }
}
