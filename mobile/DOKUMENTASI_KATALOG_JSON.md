# Dokumentasi Aplikasi Katalog Berbasis Data JSON (SENada)

Dokumentasi ini menjelaskan implementasi fitur **Katalog Alat & Paket Musik** berbasis file JSON lokal pada aplikasi Flutter **SENada** sesuai instruksi Tugas Pertemuan.

---

## 1. Sumber Data JSON & Registrasi Asset
- **File Data**: `senada/mobile/assets/data/equipment_catalog.json`
- **Jumlah Item**: **10 item** (memenuhi syarat minimal 8 item), mencakup kategori `Gitar & Bass`, `Amplifier`, `Drum`, `Keyboard`, `Audio & Mic`, dan `Paket Studio`.
- **Registrasi pada `pubspec.yaml`**:
  ```yaml
  flutter:
    uses-material-design: true
    assets:
      - assets/data/equipment_catalog.json
  ```

---

## 2. Struktur Data JSON & Pemetaan Model Dart

File JSON berupa *array* objek dengan struktur setiap item sebagai berikut:

```json
{
  "id": "EQ-001",
  "nama": "Fender Player Stratocaster",
  "kategori": "Gitar & Bass",
  "merk": "Fender",
  "harga_sewa": 45000,
  "satuan": "sesi",
  "rating": 4.9,
  "stok": 4,
  "tersedia": true,
  "icon": "guitar",
  "deskripsi": "Gitar elektrik klasik dengan 3 pickup single-coil...",
  "spesifikasi": [
    "Body: Alder Gloss Polyester",
    "Pickup: 3x Player Series Alnico 5 Single-Coil"
  ]
}
```

### Pemetaan ke Model Dart (`lib/models/catalog_item_model.dart`)

| Field JSON | Tipe JSON | Properti Dart (`CatalogItem`) | Tipe Dart | Keterangan |
|---|---|---|---|---|
| `id` | String | `id` | `String` | Kode unik item (`EQ-001` s/d `EQ-010`) |
| `nama` | String | `nama` | `String` | Nama alat musik atau paket |
| `kategori` | String | `kategori` | `String` | Kategori untuk filter chip |
| `merk` | String | `merk` | `String` | Merek/penyedia produk |
| `harga_sewa` | Number | `hargaSewa` | `double` | Tarif sewa (diformat Rupiah) |
| `satuan` | String | `satuan` | `String` | Satuan sewa (`sesi` / `paket`) |
| `rating` | Number | `rating` | `double` | Nilai ulasan (0.0 – 5.0) |
| `stok` | Number | `stok` | `int` | Jumlah unit tersedia |
| `tersedia` | Boolean | `tersedia` | `bool` | Status ketersediaan |
| `icon` | String | `icon` | `String` | Kunci ikon representasi item |
| `deskripsi` | String | `deskripsi` | `String` | Ringkasan penjelasan item |
| `spesifikasi` | Array of String | `spesifikasi` | `List<String>` | Daftar spesifikasi & kelengkapan |

Parsing dilakukan menggunakan `factory CatalogItem.fromJson(Map<String, dynamic> json)` dan serialisasi balik lewat `toJson()`.

---

## 3. Arsitektur Pemuatan Asinkron & `FutureBuilder`
1. **Service Asinkron (`lib/services/catalog_service.dart`)**:
   - Memanggil `await rootBundle.loadString('assets/data/equipment_catalog.json')`.
   - Mengurai string JSON menggunakan `jsonDecode(...)`, memvalidasi bahwa bentuknya adalah `List`, lalu memetakan tiap objek ke `CatalogItem.fromJson(item)`.
   - Menangkap `FormatException` dan error pembacaan aset agar dilempar sebagai `Exception` yang terbaca jelas oleh UI.
2. **Tampilan `FutureBuilder` (`lib/screens/json_catalog_screen.dart`)**:
   - `Future<List<CatalogItem>> _catalogFuture` diinisialisasi di `initState()` agar tidak memuat ulang aset setiap kali user mengetik pencarian atau mengganti filter kategori.
   - `FutureBuilder<List<CatalogItem>>` menangani 4 kondisi secara eksplisit:
     - **Loading (`ConnectionState.waiting`)**: Menampilkan `CircularProgressIndicator` dan teks status pemuatan.
     - **Error (`snapshot.hasError`)**: Menampilkan ikon error, pesan kesalahan, dan tombol **Coba Lagi**.
     - **Data Kosong (`items.isEmpty`)**: Menampilkan tampilan data kosong beserta tombol **Muat Ulang Data**.
     - **Berhasil**: Menampilkan pencarian, filter kategori, daftar 10 item katalog, dan modal detail saat item ditekan.
3. **Navigasi**:
   - Terdaftar sebagai named route `'/json-catalog'` pada `lib/main.dart` dan dapat diakses langsung melalui kartu **Katalog Alat & Paket Musik** di halaman Home (`lib/screens/home_tab.dart`).

---

## 4. Rencana & Hasil Pengujian

| No | Skenario Pengujian | Cara Menguji | Hasil yang Diharapkan | Status |
|---|---|---|---|---|
| 1 | Validasi struktur & jumlah item JSON | Verifikasi parsing JSON pada `assets/data/equipment_catalog.json` | JSON valid, terdapat 10 item (>= 8), semua 12 field wajib terisi pada setiap item | Lolos (Terverifikasi) |
| 2 | Pemuatan asinkron normal (`FutureBuilder`) | Buka kartu **Katalog Alat & Paket Musik** dari halaman Home | Muncul indikator loading singkat, lalu tampil 10 item katalog beserta harga, rating, stok, dan detail saat ditekan | Siap diuji di Flutter |
| 3 | Pencarian & filter kategori | Ketik kata kunci (mis. `Fender`) atau pilih chip kategori (`Audio & Mic`) | Daftar tersaring secara real-time; jika tidak cocok tampil pesan *"Item Tidak Ditemukan"* + tombol *Reset Pencarian* | Siap diuji di Flutter |
| 4 | Penanganan kondisi data kosong | Klik ikon labu (`Simulasi Pengujian State`) di AppBar → pilih **Uji Data Kosong** | Tampil halaman *"Data Katalog Kosong"* dengan tombol **Muat Ulang Data** | Siap diuji di Flutter |
| 5 | Penanganan kesalahan pemuatan | Klik ikon labu (`Simulasi Pengujian State`) di AppBar → pilih **Uji Error Pemuatan** | Tampil halaman *"Gagal Memuat Data Katalog"* beserta pesan error dan tombol **Coba Lagi** | Siap diuji di Flutter |
| 6 | Keamanan fitur eksisting SENada | Cek direktori `senada/backend` dan fitur booking/admin | Tidak ada file backend `.js` yang diubah; seluruh fitur SENada tetap berjalan normal | Lolos (Terverifikasi) |
