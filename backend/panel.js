import { randomUUID } from 'node:crypto';
import express from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { auth, getDb } from './firebase.js';
import { baruMasuk, cekFoto, daftarNotifikasi, masuk } from './akun.js';
import {
  bacaAturan, batalkan, batalkanTanda, bookingRef, checkin, cocokkan, masalahCheckin, prosesRefund, selesaikanSesi, slotRef, tandaiTidakDatang,
  tiketUlang, ubahJadwal,
} from './booking.js';
import { email, kabari } from './kabar.js';
import { ajukanRekening, daftarPencairan, pendapatan, periksaRekening, riwayatPencairan, setujuiPencairan, ubahPencairan } from './pencairan.js';
import { ALASAN_LAPOR, laporkanUlasan, rataRating } from './penyewa.js';
import { ATURAN_AWAL, Gagal, angka, batasTelat, cekTanggal, idDokumen, pilihan, seninDari, slotKosong, tambahHari, tanggalWib, teks, waktu } from './aturan.js';

export const panel = express.Router();
const db = () => getDb();
const STATUS = ['belum_bayar', 'aktif', 'sedang_main', 'selesai', 'tidak_datang', 'dibatalkan', 'kedaluwarsa'];
const PERAN_TIM = ['admin_utama', 'keuangan', 'layanan', 'mitra_konten'];
const PERAN_STUDIO = ['pengelola', 'resepsionis', 'operator'];

// Sesuai tabel "Yang bisa dilakukan tiap peran": u = ubah, l = lihat. Admin utama bisa semuanya.
const AKSES = {
  booking: { keuangan: 'l', layanan: 'u', mitra_konten: 'l' },
  uang: { keuangan: 'u', layanan: 'l' },
  studio: { keuangan: 'l', layanan: 'l', mitra_konten: 'u' },
  pengguna: { layanan: 'u' },
  konten: { layanan: 'l', mitra_konten: 'u' },
  pilihan: { mitra_konten: 'u' },
  aturan: {},
};

panel.use(masuk, async (req, _res, next) => {
  const staf = (await db().doc(`staf/${req.user.uid}`).get()).data();
  if (!staf) throw new Gagal(403, 'Akun ini nggak punya akses ke panel.');
  req.staf = { ...staf, nama: req.user.nama };
  next();
});

panel.get('/saya', (req, res) => res.json({ ...req.staf, email: req.user.email }));

const kodeDari = (req) => idDokumen(req.params.kode, 'Kode booking');
const tanpaTiket = ({ tiket, qris, cekLagi, ...b }) => b;

async function ambilBooking(kode) {
  const b = (await bookingRef(kode).get()).data();
  if (!b) throw new Gagal(404, 'Booking nggak ketemu.');
  return b;
}

// Per tanggal atau per bulan supaya cukup memakai indeks bawaan Firestore.
async function cariBooking(req, studioId) {
  const { tanggal, bulan = tanggalWib().slice(0, 7), status, roomId } = req.query;
  const q = String(req.query.q ?? '').toLowerCase();
  if (status) pilihan(status, 'Status', STATUS);
  if (!tanggal && !/^\d{4}-\d\d$/.test(bulan)) throw new Gagal(400, 'Bulan harus berformat YYYY-MM.');
  let query = tanggal ? db().collection('bookings').where('tanggal', '==', cekTanggal(tanggal)) : db().collection('bookings').where('bulan', '==', bulan);
  if (studioId) query = query.where('studioId', '==', studioId);
  return (await query.get()).docs.map((d) => d.data())
    .filter((b) => (!status || b.status === status) && (!roomId || b.roomId === roomId)
      && (!q || [b.kode, b.nama, studioId ? '' : b.email ?? ''].some((v) => v.toLowerCase().includes(q))))
    .sort((a, b) => b.mulai - a.mulai);
}

// ---------------- Panel studio ----------------

const studio = express.Router({ mergeParams: true });
panel.use('/studio/:studioId', (req, _res, next) => {
  if (req.staf.panel !== 'studio' || !req.staf.studioIds.includes(req.params.studioId)) throw new Gagal(403, 'Kamu nggak punya akses ke studio ini.');
  next();
}, studio);

const peran = (...boleh) => (req, _res, next) => {
  if (!['pemilik', ...boleh].includes(req.staf.peran)) throw new Gagal(403, 'Peranmu nggak bisa membuka halaman ini.');
  next();
};
const PENGELOLA = peran('pengelola');
const RESEPSIONIS = peran('pengelola', 'resepsionis');
const SEMUA = peran(...PERAN_STUDIO);

// Studio cuma melihat yang dibutuhkan buat sesi, bukan email, rekening refund, atau catatan tim.
const untukStudio = (b) => ({
  kode: b.kode, nama: b.nama, noHp: b.noHp, roomId: b.roomId, roomNama: b.roomNama, tipe: b.tipe, tanggal: b.tanggal, jam: b.jam, mulai: b.mulai, selesai: b.selesai,
  catatan: b.catatan, status: b.status, dibayarPada: b.dibayarPada ?? null, batasTelat: batasTelat(b), laporanDatang: b.laporanDatang ?? null, riwayat: b.riwayat,
  dicairkan: tambahHari(seninDari(b.tanggal), 7), sewa: b.rincian.sewa, komisi: b.rincian.komisi, diterima: b.status === 'dibatalkan' ? 0 : b.rincian.sewa - b.rincian.komisi,
});
const terlihatStudio = (b) => Boolean(b.idTransaksi); // booking baru masuk ke panel studio setelah dibayar

async function bookingStudio(req, kode = kodeDari(req)) {
  const b = await ambilBooking(kode);
  if (b.studioId !== req.params.studioId || !terlihatStudio(b)) throw new Gagal(404, 'Booking nggak ketemu.');
  return b;
}

studio.get('/', SEMUA, async (req, res) => res.json((await db().doc(`studios/${req.params.studioId}`).get()).data()));
studio.get('/notifikasi', SEMUA, async (req, res) => res.json(await daftarNotifikasi(`studios/${req.params.studioId}`)));
studio.get('/bookings', RESEPSIONIS, async (req, res) => res.json((await cariBooking(req, req.params.studioId)).filter(terlihatStudio).map(untukStudio)));
studio.get('/bookings/:kode', RESEPSIONIS, async (req, res) => res.json(untukStudio(await bookingStudio(req))));

const aksiStudio = (path, izin, jalankan) =>
  studio.post(`/bookings/:kode/${path}`, izin, async (req, res) => {
    const { kode } = await bookingStudio(req);
    res.json(untukStudio(await jalankan(kode, req.staf.nama, req.body ?? {})));
  });
aksiStudio('selesai', RESEPSIONIS, selesaikanSesi);
aksiStudio('tidak-datang', RESEPSIONIS, tandaiTidakDatang);
aksiStudio('batal-tanda', PENGELOLA, (kode, nama, { alasan }) => batalkanTanda(kode, alasan, nama));
aksiStudio('batal', RESEPSIONIS, (kode, nama, { alasan }) => batalkan(kode, { oleh: { peran: 'studio', nama }, alasan, penuh: true }));

// qr: isi QR e-ticket "kode:tiket", atau kode booking yang diketik. Tanpa `mulai` cuma mengecek.
studio.post('/checkin', RESEPSIONIS, async (req, res) => {
  const { qr, mulai, paksa } = req.body ?? {};
  const [kode, tiket] = teks(qr, 'Kode booking', 100).split(':');
  const b = await bookingStudio(req, idDokumen(kode.toUpperCase(), 'Kode booking'));
  if (mulai === true) return res.json({ masalah: null, booking: untukStudio(await checkin(b.kode, { tiket, paksa }, req.staf.nama)) });
  res.json({ masalah: masalahCheckin(b, tiket), booking: untukStudio(b) });
});

studio.get('/jadwal', SEMUA, async (req, res) => {
  const { studioId } = req.params;
  const tanggal = cekTanggal(req.query.tanggal);
  const [slots, bookings] = await Promise.all([
    db().collection('slots').where('studioId', '==', studioId).where('tanggal', '==', tanggal).get(),
    cariBooking({ query: { tanggal } }, studioId),
  ]);
  const ditutup = slots.docs.flatMap((d) => Object.entries(d.data().jam).filter(([, v]) => v.alasan).map(([jam, v]) => ({ roomId: d.data().roomId, jam: Number(jam), alasan: v.alasan })));
  const sesi = bookings.filter((b) => terlihatStudio(b) && b.status !== 'dibatalkan').map(({ kode, nama, roomId, jam, aturan, status }) => ({ kode, nama, roomId, jam, durasiJam: aturan.durasiJam, status }));
  res.json({ tanggal, sesi, ditutup });
});

function rentang({ roomId, tanggal, dari, sampai } = {}) {
  angka(dari, 'Jam mulai', 0, 23);
  angka(sampai, 'Jam selesai', dari + 1, 24);
  return { roomId: idDokumen(roomId, 'Room'), tanggal: cekTanggal(tanggal), jam: Array.from({ length: sampai - dari }, (_, i) => dari + i) };
}

studio.post('/blokir', RESEPSIONIS, async (req, res) => {
  const { studioId } = req.params;
  const { roomId, tanggal, jam } = rentang(req.body);
  const alasan = teks(req.body.alasan, 'Alasan', 100);
  await db().runTransaction(async (t) => {
    const ref = slotRef(studioId, roomId, tanggal);
    const [s, slot] = await t.getAll(db().doc(`studios/${studioId}`), ref);
    if (!s.data().rooms.some((r) => r.id === roomId)) throw new Gagal(404, 'Room nggak ketemu.');
    if (waktu(tanggal, jam.at(-1) + 1) <= Date.now()) throw new Gagal(400, 'Jam ini sudah lewat.');
    if (!jam.every((j) => slotKosong(slot.data()?.jam[j]))) throw new Gagal(409, 'Ada booking atau blokir lain di jam ini.');
    t.set(ref, { studioId, roomId, tanggal, jam: Object.fromEntries(jam.map((j) => [j, { alasan, kode: null, sampai: null }])) }, { merge: true });
  });
  res.json({ ok: true });
});

studio.post('/buka-blokir', RESEPSIONIS, async (req, res) => {
  const { roomId, tanggal, jam } = rentang(req.body);
  await db().runTransaction(async (t) => {
    const ref = slotRef(req.params.studioId, roomId, tanggal);
    const isi = (await t.get(ref)).data()?.jam;
    const dibuka = jam.filter((j) => isi?.[j]?.alasan);
    if (!dibuka.length) throw new Gagal(404, 'Nggak ada jam yang diblokir di sini.');
    t.update(ref, Object.fromEntries(dibuka.map((j) => [`jam.${j}`, FieldValue.delete()])));
  });
  res.json({ ok: true });
});

const daftarTeks = (nilai, nama, boleh) => {
  if (!Array.isArray(nilai) || nilai.length > 20) throw new Gagal(400, `${nama} harus berupa daftar.`);
  return [...new Set(nilai.map((v) => (boleh ? pilihan(v, nama, boleh) : teks(v, nama, 200))))];
};
const bacaPilihan = async () => (await db().doc('konten/pilihan').get()).data()?.isi ?? { kategori: [], fasilitas: [], tipe: [], area: [] };

function cekJamBuka(jam) {
  return Object.fromEntries(['seninKamis', 'jumat', 'akhirPekan'].map((k) => {
    const buka = angka(jam?.[k]?.[0], 'Jam buka', 0, 22);
    return [k, [buka, angka(jam[k][1], 'Jam tutup', buka + 1, 24)]];
  }));
}

function cekProfil(isi, pil) {
  const u = {};
  if (isi.nama !== undefined) u.nama = teks(isi.nama, 'Nama studio', 100);
  if (isi.tentang !== undefined) u.tentang = teks(isi.tentang, 'Tentang studio', 1000);
  if (isi.alamat !== undefined) u.alamat = teks(isi.alamat, 'Alamat', 200);
  if (isi.whatsapp !== undefined) u.whatsapp = teks(isi.whatsapp, 'WhatsApp', 20);
  if (isi.telepon !== undefined) u.telepon = teks(isi.telepon, 'Telepon', 20);
  if (isi.aturanStudio !== undefined) u.aturanStudio = daftarTeks(isi.aturanStudio, 'Aturan studio');
  if (isi.fasilitas !== undefined) u.fasilitas = daftarTeks(isi.fasilitas, 'Fasilitas', pil.fasilitas);
  if (isi.kategori !== undefined) u.kategori = daftarTeks(isi.kategori, 'Kategori', pil.kategori);
  if (isi.jamBuka !== undefined) u.jamBuka = cekJamBuka(isi.jamBuka);
  if (isi.foto !== undefined) u.foto = daftarTeks(isi.foto, 'Foto').map(cekFoto);
  return u;
}

studio.patch('/', PENGELOLA, async (req, res) => {
  const ubah = cekProfil(req.body ?? {}, await bacaPilihan());
  if (!Object.keys(ubah).length) throw new Gagal(400, 'Nggak ada yang diubah.');
  await db().doc(`studios/${req.params.studioId}`).update(ubah);
  res.json(ubah);
});

const ubahRooms = (studioId, ubah) =>
  db().runTransaction(async (t) => {
    const ref = db().doc(`studios/${studioId}`);
    const rooms = await ubah((await t.get(ref)).data().rooms, t);
    t.update(ref, { rooms });
    return rooms;
  });

// roomId `baru` untuk menambah room.
studio.put('/rooms/:roomId', PENGELOLA, async (req, res) => {
  const { nama, tipe, kapasitas, ukuran, harga, dibuka } = req.body ?? {};
  const pil = await bacaPilihan();
  const isi = {
    nama: teks(nama, 'Nama room', 50), tipe: pilihan(tipe, 'Tipe', pil.tipe), kapasitas: angka(kapasitas, 'Kapasitas', 1, 100),
    ukuran: teks(ukuran, 'Ukuran', 50), harga: angka(harga, 'Harga per jam', 1000, 10_000_000), dibuka: dibuka !== false,
  };
  const { roomId } = req.params;
  res.json(await ubahRooms(req.params.studioId, (rooms) => {
    if (roomId === 'baru') return [...rooms, { id: randomUUID().slice(0, 8), alat: [], ...isi }];
    if (!rooms.some((r) => r.id === roomId)) throw new Gagal(404, 'Room nggak ketemu.');
    return rooms.map((r) => (r.id === roomId ? { ...r, ...isi } : r));
  }));
});

studio.delete('/rooms/:roomId', PENGELOLA, async (req, res) => {
  const { studioId, roomId } = req.params;
  res.json(await ubahRooms(studioId, async (rooms, t) => {
    const aktif = await t.get(db().collection('bookings').where('studioId', '==', studioId).where('roomId', '==', roomId).where('status', 'in', ['belum_bayar', 'aktif', 'sedang_main']).limit(1));
    if (!aktif.empty) throw new Gagal(409, 'Selesaikan atau batalkan dulu booking yang masih aktif.');
    return rooms.filter((r) => r.id !== roomId);
  }));
});

studio.put('/rooms/:roomId/alat', peran('pengelola', 'operator'), async (req, res) => {
  if (!Array.isArray(req.body) || req.body.length > 100) throw new Gagal(400, 'Alat harus berupa daftar.');
  const alat = req.body.map((a) => ({
    nama: teks(a?.nama, 'Nama alat', 100), merek: teks(a.merek, 'Merek dan tipe', 100), jumlah: angka(a.jumlah, 'Jumlah', 1, 999),
    kategori: pilihan(a.kategori, 'Kategori', ['Instrumen', 'Audio & Amplifier', 'Vokal & Aksesoris']), kondisi: pilihan(a.kondisi, 'Kondisi', ['baik', 'servis', 'rusak']),
  }));
  await ubahRooms(req.params.studioId, (rooms) => {
    if (!rooms.some((r) => r.id === req.params.roomId)) throw new Gagal(404, 'Room nggak ketemu.');
    return rooms.map((r) => (r.id === req.params.roomId ? { ...r, alat } : r));
  });
  res.json(alat);
});

const semuaUlasan = async (query) => (await query.get()).docs.map((d) => d.data()).sort((a, b) => b.dibuat - a.dibuat);

studio.get('/ulasan', PENGELOLA, async (req, res) => {
  const semua = await semuaUlasan(db().collection('ulasan').where('studioId', '==', req.params.studioId));
  res.json(semua.filter((u) => !u.disembunyikan).map(({ uid, laporan, ...u }) => u));
});

async function ulasanStudio(req) {
  const ref = db().doc(`ulasan/${kodeDari(req)}`);
  if ((await ref.get()).data()?.studioId !== req.params.studioId) throw new Gagal(404, 'Ulasan nggak ketemu.');
  return ref;
}
studio.post('/ulasan/:kode/balas', PENGELOLA, async (req, res) => {
  await (await ulasanStudio(req)).update({ balasan: { teks: teks(req.body?.teks, 'Balasan', 500), pada: Date.now() } });
  res.json({ ok: true });
});
studio.post('/ulasan/:kode/lapor', PENGELOLA, async (req, res) => {
  await ulasanStudio(req);
  await laporkanUlasan(req.params.kode, `studio:${req.params.studioId}`, req.body?.alasan);
  res.json({ ok: true });
});

// shortcut: staf harus sudah punya akun, tambahkan undangan lewat email kalau pendaftaran panel dibuat
async function cariAkun(nilai) {
  const u = await auth().getUserByEmail(teks(nilai, 'Email', 254)).catch(() => {
    throw new Gagal(404, 'Email ini belum punya akun Senada. Minta dia daftar dulu di aplikasi.');
  });
  return { uid: u.uid, email: u.email };
}

const PEMILIK = peran();
studio.get('/pendapatan', PENGELOLA, async (req, res) => res.json(await pendapatan(req.params.studioId, req.query.bulan)));
studio.put('/rekening', PEMILIK, async (req, res) => {
  baruMasuk(req);
  res.json(await ajukanRekening(req.params.studioId, req.body));
});

studio.get('/staf', PEMILIK, async (req, res) => {
  const snap = await db().collection('staf').where('studioIds', 'array-contains', req.params.studioId).get();
  res.json(snap.docs.map((d) => ({ uid: d.id, email: d.data().email, peran: d.data().peran })));
});

studio.put('/staf', PEMILIK, async (req, res) => {
  const { uid, email: surel } = await cariAkun(req.body?.email);
  const jadi = pilihan(req.body.peran, 'Peran', PERAN_STUDIO);
  const { studioId } = req.params;
  await db().runTransaction(async (t) => {
    const ref = db().doc(`staf/${uid}`);
    const lama = (await t.get(ref)).data();
    if (lama && (lama.panel !== 'studio' || lama.peran === 'pemilik' || lama.studioIds.some((s) => !req.staf.studioIds.includes(s)))) {
      throw new Gagal(409, 'Akun ini sudah dipakai di panel lain atau pemilik studio.');
    }
    t.set(ref, { panel: 'studio', peran: jadi, email: surel, studioIds: [...new Set([...(lama?.studioIds ?? []), studioId])] });
  });
  res.json({ uid, email: surel, peran: jadi });
});

studio.delete('/staf/:uid', PEMILIK, async (req, res) => {
  await db().runTransaction(async (t) => {
    const ref = db().doc(`staf/${idDokumen(req.params.uid, 'Staf')}`);
    const s = (await t.get(ref)).data();
    if (!s?.studioIds?.includes(req.params.studioId)) throw new Gagal(404, 'Staf nggak ketemu.');
    if (s.peran === 'pemilik') throw new Gagal(409, 'Pemilik nggak bisa dihapus dari sini. Hubungi tim Senada.');
    const sisa = s.studioIds.filter((id) => id !== req.params.studioId);
    if (sisa.length) t.update(ref, { studioIds: sisa });
    else t.delete(ref);
  });
  res.json({ ok: true });
});

// ---------------- Panel Tim Senada ----------------

const tim = express.Router();
panel.use('/tim', (req, _res, next) => {
  if (req.staf.panel !== 'senada') throw new Gagal(403, 'Halaman ini cuma buat tim Senada.');
  next();
}, tim);

const izin = (bagian, butuh) => (req, _res, next) => {
  const punya = req.staf.peran === 'admin_utama' ? 'u' : AKSES[bagian][req.staf.peran];
  if (!punya || (butuh === 'u' && punya !== 'u')) throw new Gagal(403, 'Peranmu nggak bisa melakukan ini.');
  next();
};
const lihat = (path, bagian, ambil) => tim.get(path, izin(bagian, 'l'), async (req, res) => res.json(await ambil(req)));
// Setiap perubahan yang berhasil masuk Log Aktivitas.
const ubah = (metode, path, bagian, aktivitas, jalankan) =>
  tim[metode](path, izin(bagian, 'u'), async (req, res) => {
    const hasil = await jalankan(req, req.body ?? {});
    const terkait = req.params.kode ?? req.params.id ?? req.params.uid ?? null;
    await db().collection('log').add({ aktivitas, terkait, uid: req.user.uid, nama: req.staf.nama, pada: Date.now() });
    res.json(hasil ?? { ok: true });
  });

lihat('/notifikasi', 'booking', () => daftarNotifikasi('tim/senada'));
lihat('/bookings', 'booking', async (req) => (await cariBooking(req)).map(({ kode, nama, email: surel, studioNama, roomNama, tipe, tanggal, jam, rincian, status }) => ({ kode, nama, email: surel, studioNama, roomNama, tipe, tanggal, jam, total: rincian.total, status })));
lihat('/bookings/:kode', 'booking', async (req) => tanpaTiket(await ambilBooking(kodeDari(req))));
ubah('post', '/bookings/:kode/jadwal', 'booking', 'Mengubah jadwal booking', async (req, { tanggal, jam }) => tanpaTiket(await ubahJadwal(kodeDari(req), { tanggal, jam }, req.staf.nama)));
ubah('post', '/bookings/:kode/tiket', 'booking', 'Mengirim ulang e-ticket', async (req) => tanpaTiket(await tiketUlang(kodeDari(req), req.staf.nama)));
ubah('post', '/bookings/:kode/batal', 'booking', 'Membatalkan booking', async (req, { alasan }) => {
  pilihan(alasan, 'Alasan', ['Diminta penyewa', 'Studio tutup atau alat rusak', 'Terindikasi penipuan']);
  return tanpaTiket(await batalkan(kodeDari(req), { oleh: { peran: 'tim', nama: req.staf.nama }, alasan, penuh: alasan === 'Studio tutup atau alat rusak' }));
});
ubah('post', '/bookings/:kode/catatan', 'booking', 'Menambah catatan booking', async (req, isi) => {
  const catatan = { teks: teks(isi.teks, 'Catatan', 500), nama: req.staf.nama, pada: Date.now() };
  await ambilBooking(kodeDari(req));
  await bookingRef(kodeDari(req)).update({ catatanTim: FieldValue.arrayUnion(catatan) });
});

lihat('/pembayaran/dicek', 'uang', async () => (await db().collection('bookings').where('bayarTelat.status', '==', 'dicek').get()).docs.map((d) => tanpaTiket(d.data())));
ubah('post', '/bookings/:kode/cocokkan', 'uang', 'Mencocokkan pembayaran', async (req, { keputusan }) =>
  tanpaTiket(await cocokkan(kodeDari(req), pilihan(keputusan, 'Keputusan', ['aktifkan', 'kembalikan']), req.staf.nama)));
lihat('/refund', 'uang', async (req) => {
  const status = daftarStatus(req.query.status);
  return (await db().collection('bookings').where('refund.status', 'in', status).get()).docs.map((d) => tanpaTiket(d.data()));
});
const daftarStatus = (nilai = 'menunggu') => String(nilai).split(',').map((s) => pilihan(s, 'Status refund', ['menunggu_rekening', 'menunggu', 'ditahan', 'gagal', 'terkirim']));
ubah('post', '/bookings/:kode/refund', 'uang', 'Memproses refund', async (req, isi) => tanpaTiket(await prosesRefund(kodeDari(req), isi, req.staf.nama)));

lihat('/pencairan', 'uang', () => daftarPencairan());
lihat('/pencairan/riwayat', 'uang', () => riwayatPencairan());
ubah('post', '/pencairan', 'uang', 'Menyetujui pencairan', (req, { studio: daftar }) => {
  baruMasuk(req); // pengganti kode autentikator sampai verifikasi 2 langkah ada
  return setujuiPencairan(daftar, req.staf.nama);
});
ubah('post', '/pencairan/:id', 'uang', 'Mengubah status pencairan', (req, isi) => ubahPencairan(idDokumen(req.params.id, 'Pencairan'), isi, req.staf.nama));
lihat('/rekening', 'uang', async () => (await db().collection('rekening').where('status', '==', 'dicek').get()).docs.map((d) => ({ studioId: d.id, ...d.data() })));
ubah('post', '/rekening/:id', 'uang', 'Memeriksa rekening studio', (req, isi) => periksaRekening(idDokumen(req.params.id, 'Studio'), isi, req.staf.nama));

lihat('/studios', 'studio', async () => (await db().collection('studios').get()).docs.map((d) => ({ id: d.id, ...d.data(), rating: rataRating(d.data().rating) })));
ubah('post', '/studios', 'studio', 'Menambah studio', async (_req, isi) => {
  const pil = await bacaPilihan();
  const wajib = { nama: isi.nama ?? '', tentang: isi.tentang ?? '', alamat: isi.alamat ?? '', whatsapp: isi.whatsapp ?? '', telepon: isi.telepon ?? '', kategori: isi.kategori, fasilitas: isi.fasilitas ?? [], jamBuka: isi.jamBuka ?? {}, aturanStudio: isi.aturanStudio ?? [], foto: isi.foto ?? [] };
  if (!Number.isFinite(isi.lat) || !Number.isFinite(isi.lng)) throw new Gagal(400, 'Titik peta (lat, lng) wajib diisi.');
  const s = { ...cekProfil({ ...wajib, kategori: isi.kategori ?? null }, pil), area: teks(isi.area, 'Area', 50), kota: pilihan(isi.kota, 'Kota', pil.area), pengelola: teks(isi.pengelola, 'Pengelola', 100), lat: isi.lat, lng: isi.lng };
  const pemilik = await cariAkun(isi.emailPemilik);
  const ref = db().collection('studios').doc();
  await db().runTransaction(async (t) => {
    const stafRef = db().doc(`staf/${pemilik.uid}`);
    const lama = (await t.get(stafRef)).data();
    if (lama && !(lama.panel === 'studio' && lama.peran === 'pemilik')) throw new Gagal(409, 'Akun ini sudah dipakai di panel lain.');
    t.create(ref, { ...s, rooms: [], rating: {}, aktif: false, alasanNonaktif: null, dibuat: Date.now() });
    t.set(stafRef, { panel: 'studio', peran: 'pemilik', email: pemilik.email, studioIds: [...(lama?.studioIds ?? []), ref.id] });
  });
  return { id: ref.id };
});
ubah('post', '/studios/:id/aktif', 'studio', 'Mengubah status studio', (req, { aktif, alasan }) =>
  db().runTransaction(async (t) => {
    const ref = db().doc(`studios/${idDokumen(req.params.id, 'Studio')}`);
    const s = (await t.get(ref)).data();
    if (!s) throw new Gagal(404, 'Studio nggak ketemu.');
    if (aktif !== true) return void t.update(ref, { aktif: false, alasanNonaktif: teks(alasan, 'Alasan', 200) });
    if (!s.rooms.some((r) => r.dibuka) || s.foto.length < 6) throw new Gagal(409, 'Lengkapi minimal 1 room dan 6 foto dulu.');
    t.update(ref, { aktif: true, alasanNonaktif: null });
  }));

lihat('/ulasan', 'studio', async (req) => {
  const ulasan = db().collection('ulasan');
  if (req.query.dilaporkan === '1') return semuaUlasan(ulasan.where('dilaporkan', '==', true));
  return semuaUlasan(ulasan.orderBy('dibuat', 'desc').limit(200));
});
const ALASAN_SEMBUNYI = ['Promosi atau spam', 'Berisi data pribadi', 'Kata kasar', 'Salah studio'];
// tampil: true menampilkan lagi sekaligus menutup laporannya.
ubah('post', '/ulasan/:kode/tampil', 'studio', 'Memeriksa ulasan', (req, { tampil, alasan }) =>
  db().runTransaction(async (t) => {
    const ref = db().doc(`ulasan/${kodeDari(req)}`);
    const u = (await t.get(ref)).data();
    if (!u) throw new Gagal(404, 'Ulasan nggak ketemu.');
    const disembunyikan = tampil === true ? null : pilihan(alasan, 'Alasan', ALASAN_SEMBUNYI);
    t.update(ref, { disembunyikan, laporan: [], dilaporkan: false });
    const selisih = Number(Boolean(u.disembunyikan)) - Number(Boolean(disembunyikan));
    if (selisih) t.update(db().doc(`studios/${u.studioId}`), { [`rating.${u.bintang}`]: FieldValue.increment(selisih) });
  }));

lihat('/pengguna', 'pengguna', async (req) => {
  const users = db().collection('users');
  const q = String(req.query.q ?? '').trim();
  const snap = await (q ? users.where('email', '==', q.toLowerCase()) : users.orderBy('dibuat', 'desc').limit(200)).get();
  return snap.docs.map((d) => ({ uid: d.id, nama: d.data().nama, email: d.data().email, noHp: d.data().noHp, dibuat: d.data().dibuat, diblokir: d.data().diblokir ?? null }));
});
ubah('post', '/pengguna/:uid/blokir', 'pengguna', 'Mengubah blokir pengguna', async (req, { blokir, alasan }) => {
  const uid = idDokumen(req.params.uid, 'Pengguna');
  const ref = db().doc(`users/${uid}`);
  if (!(await ref.get()).exists) throw new Gagal(404, 'Pengguna nggak ketemu.');
  // Kalau tidak, layanan pengguna bisa mengunci admin utama dari panel.
  if ((await db().doc(`staf/${uid}`).get()).exists) throw new Gagal(409, 'Ini akun panel. Cabut aksesnya dulu.');
  await ref.update({ diblokir: blokir === false ? null : { alasan: teks(alasan, 'Alasan', 200), oleh: req.staf.nama, pada: Date.now() } });
  if (blokir !== false) await auth().revokeRefreshTokens(uid);
});

lihat('/bantuan', 'pengguna', async (req) => {
  const status = pilihan(req.query.status ?? 'belum_dibalas', 'Status', ['belum_dibalas', 'diproses', 'selesai']);
  return (await db().collection('percakapan').where('status', '==', status).get()).docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.diubah - b.diubah);
});
ubah('post', '/bantuan/:id', 'pengguna', 'Membalas bantuan', async (req, { pesan, selesai }) => {
  const isi = teks(pesan, 'Balasan', 1000, selesai !== true);
  await db().runTransaction(async (t) => {
    const ref = db().doc(`percakapan/${idDokumen(req.params.id, 'Percakapan')}`);
    const p = (await t.get(ref)).data();
    if (!p) throw new Gagal(404, 'Percakapan nggak ketemu.');
    const now = Date.now();
    const perubahan = { status: selesai === true ? 'selesai' : 'diproses', petugas: req.staf.nama, diubah: now };
    if (isi) {
      perubahan.pesan = [...p.pesan, { dari: 'tim', nama: req.staf.nama, teks: isi, pada: now }];
      kabari(t, `users/${p.uid}`, 'Tim Senada membalas', isi, p.kode);
    }
    t.update(ref, perubahan);
  });
});

const waktuOpsional = (nilai, nama) => (nilai === undefined || nilai === null ? null : angka(nilai, nama, 0, 4e12));
const BENTUK = {
  bagian: (v) => ({ judul: teks(v?.judul, 'Judul', 200), teks: teks(v.teks, 'Isi', 5000) }),
  faq: (v) => ({ tanya: teks(v?.tanya, 'Pertanyaan', 200), jawab: teks(v.jawab, 'Jawaban', 1000), tampil: v.tampil !== false }),
  banner: (v) => ({
    judul: teks(v?.judul, 'Judul', 100), keterangan: teks(v.keterangan, 'Keterangan', 200), tombol: teks(v.tombol, 'Tulisan tombol', 30), tujuan: teks(v.tujuan, 'Buka halaman', 200),
    gambar: v.gambar ? cekFoto(v.gambar) : null, mulai: waktuOpsional(v.mulai, 'Mulai tayang'), selesai: waktuOpsional(v.selesai, 'Selesai tayang'), tampil: v.tampil !== false,
  }),
};
const susun = (isi, bentuk) => {
  if (!Array.isArray(isi) || isi.length > 100) throw new Gagal(400, 'Isi harus berupa daftar.');
  return isi.map(bentuk);
};
lihat('/konten/:id', 'konten', async (req) => (await db().doc(`konten/${pilihan(req.params.id, 'Konten', ['syarat', 'privasi', 'faq', 'banner'])}`).get()).data() ?? null);
ubah('put', '/konten/:id', 'konten', 'Mengubah konten', async (req, { isi, versi }) => {
  const id = pilihan(req.params.id, 'Konten', ['syarat', 'privasi', 'faq', 'banner']);
  const kebijakan = ['syarat', 'privasi'].includes(id);
  const data = { isi: susun(isi, BENTUK[kebijakan ? 'bagian' : id]), diubah: Date.now() };
  if (kebijakan) data.versi = teks(versi, 'Versi', 20); // aplikasi minta persetujuan lagi kalau beda dengan setujuVersi
  await db().doc(`konten/${id}`).set(data);
});
ubah('put', '/pilihan', 'pilihan', 'Mengubah area dan kategori', async (_req, isi) => {
  await db().doc('konten/pilihan').set({ isi: Object.fromEntries(['kategori', 'fasilitas', 'tipe', 'area'].map((k) => [k, daftarTeks(isi[k], k)])), diubah: Date.now() });
});

lihat('/aturan', 'aturan', () => bacaAturan());
ubah('put', '/aturan', 'aturan', 'Mengubah aturan dan biaya', async (_req, isi) => {
  const batas = { biayaLayanan: [0, 1e6], biayaAplikasi: [0, 1e6], ppn: [0, 100], komisi: [0, 100], batasBayarMenit: [1, 60], durasiJam: [1, 12], batasUbahHari: [0, 30], batasTelatMenit: [0, 60], maksHari: [1, 90] };
  if (typeof isi.refundHariSama !== 'boolean') throw new Gagal(400, 'refundHariSama harus true atau false.');
  const baru = Object.fromEntries(Object.keys(ATURAN_AWAL).map((k) => [k, batas[k] ? angka(isi[k], k, ...batas[k]) : isi[k]]));
  await db().doc('konten/aturan').set(baru);
});

lihat('/anggota', 'aturan', async () => (await db().collection('staf').where('panel', '==', 'senada').get()).docs.map((d) => ({ uid: d.id, ...d.data() })));
ubah('put', '/anggota', 'aturan', 'Mengatur akses anggota', async (req, isi) => {
  const { uid, email: surel } = await cariAkun(isi.email);
  if (uid === req.user.uid) throw new Gagal(409, 'Peranmu cuma bisa diganti admin utama lain.');
  const jadi = pilihan(isi.peran, 'Peran', PERAN_TIM);
  await db().runTransaction(async (t) => {
    const ref = db().doc(`staf/${uid}`);
    if ((await t.get(ref)).data()?.panel === 'studio') throw new Gagal(409, 'Akun ini sudah dipakai di panel studio.');
    t.set(ref, { panel: 'senada', peran: jadi, email: surel });
    email(t, surel, 'Kamu bisa membuka panel Senada', `${req.staf.nama} memberi kamu akses sebagai ${jadi.replace('_', ' ')}.`);
  });
});
ubah('delete', '/anggota/:uid', 'aturan', 'Mencabut akses anggota', async (req) => {
  if (req.params.uid === req.user.uid) throw new Gagal(409, 'Aksesmu cuma bisa dicabut admin utama lain.');
  const ref = db().doc(`staf/${idDokumen(req.params.uid, 'Anggota')}`);
  if ((await ref.get()).data()?.panel !== 'senada') throw new Gagal(404, 'Anggota nggak ketemu.');
  await ref.delete();
});
lihat('/log', 'aturan', async () => (await db().collection('log').orderBy('pada', 'desc').limit(200).get()).docs.map((d) => d.data()));
