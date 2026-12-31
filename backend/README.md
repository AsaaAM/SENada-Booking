# Backend Senada Studio

Express + Firestore + Firebase Auth. Aturannya mengikuti desain di FigCraft: booking 2 jam, bayar QRIS 5 menit, ubah atau batal maksimal H-1, telat maksimal 15 menit.

## Menjalankan

1. `npm install`
2. Simpan kunci Firebase sebagai `serviceAccountKey.json` (jangan pernah di-commit), lalu `cp .env.example .env`.
3. Di Firebase Console, nyalakan Authentication (Email/Password dan Google) dan pasang ekstensi **Trigger Email** dengan koleksi `mail`. Tanpa ekstensi itu kode 6 digit cuma tersimpan di koleksi `mail`, nggak terkirim.
4. `npm run seed` mengisi studio contoh dan konten. Yang sudah ada nggak ditimpa.
5. `npm run dev`
6. Daftar satu akun lewat aplikasi, lalu `npm run seed -- email@kamu.com` buat menjadikannya admin utama.

`firestore.rules` menutup akses langsung dari aplikasi. Pasang dengan `firebase deploy --only firestore:rules --project <id-project>`. Ini mengganti aturan yang sekarang aktif.

`npm test` menguji semua alur di emulator lokal (butuh Firebase CLI dan Java), nggak menyentuh data asli.

## Login

Aplikasi masuk lewat Firebase Auth SDK, bukan lewat backend. Setelah itu panggil `POST /api/akun/masuk`, lalu kirim `Authorization: Bearer <idToken>` di setiap permintaan. Setelah verifikasi email, panggil `getIdToken(true)`. Ganti email, hapus akun, ganti rekening studio, dan menyetujui pencairan butuh login ulang maksimal 5 menit sebelumnya.

Kesalahan selalu berbentuk `{ "error": "pesan siap tampil", ... }`. Waktu berupa milidetik, tanggal `YYYY-MM-DD` WIB, `jam` berupa angka 0–23.

## Aplikasi penyewa (`/api`)

| Layar | Endpoint |
|---|---|
| Daftar, Masuk | `POST /akun/masuk {nama?}` |
| Verifikasi Email | `POST /akun/verifikasi {kode}`, `POST /akun/verifikasi/kirim` |
| Lupa Kata Sandi | `POST /akun/lupa-sandi {email}`, `POST /akun/sandi-baru {email, kode, sandi}` |
| Profil, Edit Profil, Pengaturan Notifikasi | `GET /akun`, `PATCH /akun {nama, noHp, foto, notif, setujuVersi}` |
| Ganti Email | `POST /akun/email {email}`, `POST /akun/email/verifikasi {kode}` |
| Hapus Akun | `DELETE /akun {alasan?}` |
| Notifikasi | `GET /akun/notifikasi`, `POST /akun/notifikasi/dibaca` |
| Favorit, Terakhir Dilihat | `PUT` / `DELETE /akun/favorit/:studioId`, `PUT /akun/dilihat/:studioId`, isinya lewat `GET /studios?id=a,b` |
| Home, Cari, Filter, Peta | `GET /studios?q&kota&area&kategori&fasilitas&hargaMin&hargaMaks&kapasitas&tanggal&lat&lng&urut=terdekat\|rating\|termurah` |
| Detail Studio, Ulasan | `GET /studios/:id`, `GET /studios/:id/ulasan?bintang&foto=1` |
| Pilih Jadwal | `GET /studios/:id/jadwal?tanggal`, `POST /bookings {studioId, roomId, tanggal, jam, catatan?}` |
| Kode Pembayaran | `POST /bookings/:kode/qris` (juga buat Coba Lagi) |
| Sudah terlanjur bayar? | `POST /bookings/:kode/cek-bayar` |
| Pesanan Saya, Detail, E-Ticket | `GET /bookings`, `GET /bookings/:kode` (`qrCheckin` = isi QR) |
| Ubah Jadwal | `POST /bookings/:kode/jadwal {tanggal, jam}` |
| Batalkan Pesanan | `POST /bookings/:kode/batal {alasan, rekening: {bank, nomor, nama}}` (belum bayar: kosong) |
| Isi / Perbaiki Rekening | `POST /bookings/:kode/rekening {bank, nomor, nama}` |
| Merasa datang? Laporkan | `POST /bookings/:kode/lapor-datang` |
| Tulis Ulasan, Ulasan Saya | `POST /bookings/:kode/ulasan {bintang, teks?, foto?}`, `GET /ulasan`, `POST /ulasan/:kode/lapor {alasan}` |
| Pusat Bantuan | `GET /bantuan`, `POST /bantuan {topik, pesan, kode?}`, `POST /bantuan/:id/pesan {pesan}` |
| S&K, Privasi, FAQ, Banner, Filter | `GET /konten/syarat\|privasi\|faq\|banner\|pilihan\|aturan` |

Status booking: `belum_bayar`, `aktif`, `sedang_main`, `selesai`, `tidak_datang`, `dibatalkan`, `kedaluwarsa`. "Dicek" = `bayarTelat.status: "dicek"`.
Status refund: `menunggu_rekening`, `ditahan` (nama nggak cocok), `menunggu`, `gagal`, `terkirim`.

## Panel studio (`/api/panel/studio/:studioId`)

`GET /`, `PATCH /`, `GET /notifikasi`, `GET /bookings?tanggal|bulan&status&roomId&q`, `GET /bookings/:kode`, `POST /bookings/:kode/selesai|tidak-datang|batal|batal-tanda`, `POST /checkin {qr, mulai?, paksa?}`, `GET /jadwal?tanggal`, `POST /blokir`, `POST /buka-blokir`, `PUT /rooms/:id` (`baru` buat menambah), `DELETE /rooms/:id`, `PUT /rooms/:id/alat`, `GET /ulasan`, `POST /ulasan/:kode/balas|lapor`, `GET` / `PUT /staf`, `DELETE /staf/:uid`, `GET /pendapatan?bulan=YYYY-MM` (pemilik dan pengelola), `PUT /rekening {bank, nomor, nama}` (pemilik saja)

## Panel tim Senada (`/api/panel/tim`)

`GET /notifikasi`, `GET /bookings`, `GET /bookings/:kode`, `POST /bookings/:kode/jadwal|tiket|batal|catatan|cocokkan|refund`, `GET /pembayaran/dicek`, `GET /refund?status`, `GET` / `POST /pencairan {studio: [{studioId, dibayar}]}`, `GET /pencairan/riwayat`, `POST /pencairan/:id {aksi: gagal|kirim_ulang, alasan?}`, `GET /rekening`, `POST /rekening/:studioId {cocok, nomor, alasan?}`, `GET` / `POST /studios`, `POST /studios/:id/aktif`, `GET /ulasan?dilaporkan=1`, `POST /ulasan/:kode/tampil`, `GET /pengguna?q=email`, `POST /pengguna/:uid/blokir`, `GET /bantuan?status`, `POST /bantuan/:id`, `GET` / `PUT /konten/:id`, `PUT /pilihan`, `GET` / `PUT /aturan`, `GET` / `PUT /anggota`, `DELETE /anggota/:uid`, `GET /log`

`GET /api/panel/saya` memberi tahu peran dan studio akun yang sedang masuk.

## Pencairan

- Minggunya Senin sampai Minggu, dan baru bisa disetujui mulai hari Senin berikutnya. Yang dihitung sesi `selesai` dan `tidak_datang`, dikurangi komisi.
- `dibayar` harus sama dengan angka di `GET /pencairan`. Kalau hitungannya sudah berubah, studio itu ditolak dan yang lain tetap jalan. Hasilnya dicek per studio: ada `id` kalau berhasil, `error` kalau nggak.
- Rekening baru menahan pencairan sampai tim menyetujuinya. Sesi yang tertahan ikut pencairan berikutnya.
- Sesi yang di-refund setelah dicairkan dipotong dari pencairan berikutnya.
- `POST /pencairan` cuma mencatat dan langsung berstatus `terkirim`. Uangnya ditransfer manual oleh tim ke rekening yang ada di jawabannya.

## Belum ada

Pendaftaran mitra, undangan dan verifikasi 2 langkah panel, promo terjadwal, unduh CSV, dan push notification ke HP. Uang refund juga ditransfer manual oleh tim, backend cuma mencatat statusnya.
