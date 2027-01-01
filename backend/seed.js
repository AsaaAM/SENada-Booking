// node seed.js            mengisi studio contoh dan konten dari desain (yang sudah ada tidak ditimpa)
// node seed.js a@b.com    menjadikan akun yang sudah terdaftar sebagai admin utama panel
import { auth, getDb } from './firebase.js';
import { ATURAN_AWAL } from './aturan.js';

const db = getDb();
const now = Date.now();
const room = (n, tipe, harga, kapasitas = 4) => ({ id: `room-${n}`, nama: `Room ${n}`, tipe, kapasitas, ukuran: '5 × 4 m', harga, dibuka: true, alat: [] });
const alat = (nama, merek, jumlah, kategori, kondisi = 'baik') => ({ nama, merek, jumlah, kategori, kondisi });
const alatAkustika = [
  alat('Drum Set', 'Yamaha Stage Custom + Zildjian', 1, 'Instrumen'), alat('Gitar Listrik', 'Fender Stratocaster Standard', 2, 'Instrumen'),
  alat('Bass Listrik', 'Ibanez 4-String', 1, 'Instrumen'), alat('Keyboard', 'Roland Juno-DS 61 Keys', 1, 'Instrumen'),
  alat('Speaker Aktif', 'Yamaha DBR12 (12 inch)', 2, 'Audio & Amplifier'), alat('Ampli Gitar & Bass', 'Marshall DSL40 & Ampeg BA-115', 3, 'Audio & Amplifier'),
  alat('Audio Mixer', 'Soundcraft Ui16 (16 channel)', 1, 'Audio & Amplifier'), alat('Mic Vokal', 'Shure SM58 + Stand Mic', 3, 'Vokal & Aksesoris'),
  alat('Headphone Monitor', 'Audio-Technica ATH-M40x', 4, 'Vokal & Aksesoris'),
];
// Titik peta cuma perkiraan per area.
const studios = {
  akustika: ['Akustika Space', 'Akustika Music Group', 'Kemanggisan', 'Jakarta Barat', 'Jl. Kemanggisan Raya No. 45, Palmerah, Jakarta Barat', -6.2009, 106.7852,
    [room(1, 'Deluxe', 150000, 6), room(2, 'Deluxe', 150000, 6), room(3, 'VIP', 225000, 6)].map((r) => ({ ...r, alat: alatAkustika }))],
  gema: ['Gema Studio', 'Kelola sendiri', 'Kemanggisan', 'Jakarta Barat', 'Kemanggisan, Jakarta Barat', -6.1975, 106.7831, [room(1, 'Regular', 120000, 6), room(2, 'Regular', 120000, 6)]],
  irama: ['Irama Space', 'Kelola sendiri', 'Kemanggisan', 'Jakarta Barat', 'Jl. Anggrek Cakra No. 7, Palmerah, Jakarta Barat', -6.1998, 106.7809, [room(1, 'Regular', 130000), room(2, 'Regular', 130000)]],
  'ruang-nada': ['Ruang Nada Studio', 'Kelola sendiri', 'Tanjung Duren', 'Jakarta Barat', 'Tanjung Duren, Jakarta Barat', -6.1772, 106.7855, [room(1, 'Regular', 110000, 6), room(2, 'Regular', 110000, 6)]],
  melodi: ['Melodi Hub', 'Kelola sendiri', 'Tanjung Duren', 'Jakarta Barat', 'Tanjung Duren, Jakarta Barat', -6.1749, 106.7886, [room(1, 'Regular', 100000), room(2, 'Regular', 100000)]],
  bintaro: ['Senada Studio Bintaro', 'Senada Studio', 'Bintaro', 'Tangerang', 'Jl. Bintaro Utama No. 8, Bintaro, Tangerang Selatan', -6.2726, 106.7415, [room(1, 'Deluxe', 150000), room(2, 'Regular', 100000)]],
  kemang: ['Senada Studio Kemang', 'Senada Studio', 'Kemang', 'Jakarta Selatan', 'Jl. Kemang Raya No. 12, Kemang, Jakarta Selatan', -6.2607, 106.8136, [room(1, 'Regular', 100000), room(2, 'Regular', 120000), room(3, 'VIP', 225000, 8)]],
  'nada-kita': ['Nada Kita', 'Kelola sendiri', 'Palmerah', 'Jakarta Barat', 'Palmerah, Jakarta Barat', -6.2071, 106.7972, [room(1, 'Regular', 115000), room(2, 'Regular', 115000)], 'Renovasi gedung sampai 15 Jan 2027'],
};
const pilihan = {
  kategori: ['Rehearsal', 'Recording', 'Podcast', 'Mixing'], fasilitas: ['AC', 'Wi-Fi', 'Parkir', 'Operator'], tipe: ['Regular', 'Deluxe', 'VIP'],
  area: ['Jakarta Barat', 'Jakarta Selatan', 'Tangerang', 'Jakarta Pusat', 'Jakarta Timur', 'Jakarta Utara', 'Depok', 'Bekasi'],
};
const bagian = (...isi) => isi.map(([judul, teks]) => ({ judul, teks }));
const konten = {
  aturan: ATURAN_AWAL,
  pilihan: { isi: pilihan, diubah: now },
  syarat: { versi: '0.1', diubah: now, isi: bagian(
    ['Booking dan pembayaran', 'Pembayaran pakai QRIS dan harus selesai dalam 5 menit. Booking aktif setelah pembayaran berhasil.'],
    ['Ubah jadwal dan pembatalan', 'Jadwal bisa diubah atau dibatalkan maksimal H-1 sebelum sesi mulai.'],
    ['Refund', 'Sewa studio dan PPN dikembalikan penuh dalam 3–7 hari kerja ke rekening yang kamu isi waktu membatalkan. Biaya layanan dan biaya aplikasi tidak dikembalikan. Kalau akun dihapus, uang pesanan yang masih aktif hangus.'],
    ['Keterlambatan', 'Batas keterlambatan maksimal 15 menit dari jam mulai.'],
    ['Aturan pemakaian studio', 'Pakai alat sewajarnya dan rapikan lagi setelah sesi. Makanan cuma boleh di luar ruangan. Kerusakan karena kelalaian ditanggung penyewa.']) },
  privasi: { versi: '0.1', diubah: now, isi: bagian(
    ['Data yang disimpan', 'Nama, email, nomor HP, riwayat pesanan, ulasan, dan rekening refund kamu.'],
    ['Pemakaian data', 'Dipakai buat memproses booking, kirim notifikasi jadwal, dan bantu kamu kalau ada kendala.'],
    ['Berbagi data', 'Nama, jadwal, dan nomor HP dibagikan ke studio yang kamu pesan. Data transaksi dibagikan ke penyedia pembayaran QRIS. Data rekening cuma dipakai buat kirim refund.'],
    ['Hapus akun dan data', 'Akun bisa dihapus lewat Profil. Data pribadi dihapus setelah itu, kecuali catatan transaksi yang wajib disimpan.'],
    ['Kontak', 'Tanya soal privasi lewat Profil, lalu Pusat Bantuan.']) },
  faq: { diubah: now, isi: [
    ['Gimana cara booking studio?', 'Pilih studio, tanggal, dan jam, terus bayar pakai QRIS. E-Ticket muncul setelah pembayaran berhasil.'],
    ['Jadwal booking bisa diubah?', 'Bisa, maksimal H-1 sebelum sesi, lewat Detail Pesanan.'],
    ['Kalau dibatalkan, dana balik?', 'Sewa dan PPN kembali dalam 3–7 hari kerja kalau dibatalkan maksimal H-1. Biaya layanan dan aplikasi tidak kembali.'],
    ['Kode QR saya kedaluwarsa', 'Kode QR berlaku 5 menit. Pesan ulang selama slotnya belum diambil orang lain.'],
    ['Boleh datang telat?', 'Maksimal 15 menit dari jam mulai.'],
  ].map(([tanya, jawab]) => ({ tanya, jawab, tampil: true })) },
  banner: { diubah: now, isi: [{ judul: 'Jadwal kamu berubah?', keterangan: 'Ganti jam langsung dari Detail Pesanan sampai H-1', tombol: 'Lihat Pesanan', tujuan: 'pesanan', gambar: null, mulai: null, selesai: null, tampil: true }] },
};

async function buat(path, data) {
  try {
    await db.doc(path).create(data);
    console.log('dibuat  ', path);
  } catch (err) {
    if (err.code !== 6) throw err; // 6: sudah ada
    console.log('dilewati', path);
  }
}

const emailAdmin = process.argv[2];
if (emailAdmin) {
  const { uid, email } = await auth().getUserByEmail(emailAdmin);
  await db.doc(`staf/${uid}`).create({ panel: 'senada', peran: 'admin_utama', email });
  console.log('Admin utama:', email);
} else {
  for (const [id, isi] of Object.entries(konten)) await buat(`konten/${id}`, isi);
  for (const [id, [nama, pengelola, area, kota, alamat, lat, lng, rooms, alasanNonaktif = null]] of Object.entries(studios)) {
    await buat(`studios/${id}`, {
      nama, pengelola, area, kota, alamat, lat, lng, rooms, alasanNonaktif, aktif: !alasanNonaktif, foto: [], rating: {}, whatsapp: '', telepon: '',
      tentang: 'Ruangan ber-AC, tinggal colok dan main.', kategori: ['Rehearsal'], fasilitas: ['AC', 'Wi-Fi', 'Parkir'], dibuat: now,
      aturanStudio: ['Jangan merokok di dalam ruangan', 'Telat maksimal 15 menit', 'Ubah jadwal atau batal maksimal H-1'],
      jamBuka: { seninKamis: [10, 22], jumat: [10, 22], akhirPekan: [10, 22] },
    });
  }
}
