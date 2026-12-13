class CatalogItem {
  final String id;
  final String nama;
  final String kategori;
  final String merk;
  final double hargaSewa;
  final String satuan;
  final double rating;
  final int stok;
  final bool tersedia;
  final String icon;
  final String deskripsi;
  final List<String> spesifikasi;

  const CatalogItem({
    required this.id,
    required this.nama,
    required this.kategori,
    required this.merk,
    required this.hargaSewa,
    required this.satuan,
    required this.rating,
    required this.stok,
    required this.tersedia,
    required this.icon,
    required this.deskripsi,
    required this.spesifikasi,
  });

  factory CatalogItem.fromJson(Map<String, dynamic> json) {
    final rawSpecs = json['spesifikasi'];
    return CatalogItem(
      id: json['id']?.toString() ?? '',
      nama: json['nama']?.toString() ?? 'Tanpa Nama',
      kategori: json['kategori']?.toString() ?? 'Umum',
      merk: json['merk']?.toString() ?? '-',
      hargaSewa: (json['harga_sewa'] is num)
          ? (json['harga_sewa'] as num).toDouble()
          : double.tryParse(json['harga_sewa']?.toString() ?? '0') ?? 0.0,
      satuan: json['satuan']?.toString() ?? 'sesi',
      rating: (json['rating'] is num)
          ? (json['rating'] as num).toDouble()
          : double.tryParse(json['rating']?.toString() ?? '0') ?? 0.0,
      stok: (json['stok'] is num)
          ? (json['stok'] as num).toInt()
          : int.tryParse(json['stok']?.toString() ?? '0') ?? 0,
      tersedia: json['tersedia'] is bool ? json['tersedia'] as bool : true,
      icon: json['icon']?.toString() ?? 'music',
      deskripsi: json['deskripsi']?.toString() ?? '',
      spesifikasi: rawSpecs is List
          ? rawSpecs.map((e) => e.toString()).toList()
          : const [],
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'nama': nama,
      'kategori': kategori,
      'merk': merk,
      'harga_sewa': hargaSewa,
      'satuan': satuan,
      'rating': rating,
      'stok': stok,
      'tersedia': tersedia,
      'icon': icon,
      'deskripsi': deskripsi,
      'spesifikasi': spesifikasi,
    };
  }
}
