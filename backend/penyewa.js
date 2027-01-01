import express from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { auth, getDb } from './firebase.js';
import { baruMasuk, cekFoto, masuk, masukMeskiDiblokir } from './akun.js';
import { buatQris, cekStatusBayar, simulasi, simulasiBayar } from './bayar.js';
import { bacaAturan, batalkan, bookingRef, buatBooking, isiRekening, laporDatang, lepasDariAkun, ubahJadwal } from './booking.js';
import { kabari } from './kabar.js';
import {
  Gagal, angka, batasUbah, bisaBatal, bisaUbah, cekTanggal, idDokumen, jamBukaPada, jamMulaiKosong, pilihan, slotKosong, tanggalWib, teks, waktu,
} from './aturan.js';

export const penyewa = express.Router();

export const rataRating = (rating = {}) => {
  const jumlah = [1, 2, 3, 4, 5].reduce((n, b) => n + (rating[b] ?? 0), 0);
  const total = [1, 2, 3, 4, 5].reduce((n, b) => n + b * (rating[b] ?? 0), 0);
  return { rata: jumlah ? Math.round((total / jumlah) * 10) / 10 : null, jumlah };
};

const rad = (d) => (d * Math.PI) / 180;
function jarakKm(a, b) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return Math.round(12742 * Math.asin(Math.sqrt(h)) * 10) / 10;
}

const angkaQuery = (nilai, nama) => {
  if (nilai === undefined) return undefined;
  const n = Number(nilai);
  if (nilai === '' || !Number.isFinite(n)) throw new Gagal(400, `${nama} harus angka.`);
  return n;
};
const daftarQuery = (nilai) => (nilai === undefined ? [] : String(nilai).split(',').filter(Boolean));

async function slotPada(tanggal) {
  const snap = await getDb().collection('slots').where('tanggal', '==', tanggal).get();
  const isi = new Map(snap.docs.map((d) => [`${d.data().studioId}_${d.data().roomId}`, d.data().jam]));
  return (studioId, roomId) => isi.get(`${studioId}_${roomId}`);
}

const roomPublik = ({ alat = [], ...room }) => ({ ...room, alat: alat.filter((a) => a.kondisi !== 'rusak') });

function kartuStudio(s, rooms, slot, tanggal, aturan, posisi) {
  const kosong = rooms.map((r) => jamMulaiKosong(s, tanggal, slot(s.id, r.id), aturan));
  const termurah = rooms.reduce((a, r) => (r.harga < a.harga ? r : a));
  return {
    id: s.id, nama: s.nama, area: s.area, kota: s.kota, lat: s.lat, lng: s.lng, foto: s.foto?.[0] ?? null,
    kategori: s.kategori, fasilitas: s.fasilitas, rating: rataRating(s.rating),
    aktif: s.aktif, alasanNonaktif: s.aktif ? null : s.alasanNonaktif ?? null,
    tipe: termurah.tipe, kapasitas: Math.max(...rooms.map((r) => r.kapasitas)), hargaMulai: termurah.harga,
    jamKosong: s.aktif ? [...new Set(kosong.flat())].sort((a, b) => a - b) : [],
    jarakKm: posisi ? jarakKm(posisi, s) : null,
  };
}

// shortcut: menyaring semua studio di memori, pindah ke query berindeks kalau studionya sudah ratusan
penyewa.get('/studios', async (req, res) => {
  const { kota, area, urut = 'terdekat', id } = req.query;
  const q = String(req.query.q ?? '').toLowerCase();
  const kategori = daftarQuery(req.query.kategori);
  const fasilitas = daftarQuery(req.query.fasilitas);
  const tanggal = req.query.tanggal ? cekTanggal(req.query.tanggal) : tanggalWib();
  const [lat, lng, hargaMin = 0, hargaMaks = Infinity, kapasitas = 0] = ['lat', 'lng', 'hargaMin', 'hargaMaks', 'kapasitas'].map((k) => angkaQuery(req.query[k], k));
  const posisi = lat !== undefined && lng !== undefined ? { lat, lng } : null;
  pilihan(urut, 'Urutan', ['terdekat', 'rating', 'termurah']);
  const ids = daftarQuery(id); // untuk Favorit dan Terakhir Dilihat, yang nonaktif tetap ikut

  const [snap, slot, aturan] = await Promise.all([getDb().collection('studios').get(), slotPada(tanggal), bacaAturan()]);
  const hasil = [];
  for (const d of snap.docs) {
    const s = { id: d.id, ...d.data() };
    if (ids.length ? !ids.includes(s.id) : !s.aktif) continue;
    if ((kota && s.kota !== kota) || (area && s.area !== area)) continue;
    if (q && ![s.nama, s.area, s.kota].some((v) => v.toLowerCase().includes(q))) continue;
    if (!fasilitas.every((f) => s.fasilitas.includes(f))) continue;
    if (kategori.length && !kategori.some((k) => s.kategori.includes(k))) continue;
    const rooms = s.rooms.filter((r) => r.dibuka && r.harga >= hargaMin && r.harga <= hargaMaks && r.kapasitas >= kapasitas);
    if (rooms.length) hasil.push(kartuStudio(s, rooms, slot, tanggal, aturan, posisi));
  }
  const bandingkan = {
    terdekat: (a, b) => (posisi ? a.jarakKm - b.jarakKm : a.nama.localeCompare(b.nama)),
    rating: (a, b) => (b.rating.rata ?? 0) - (a.rating.rata ?? 0) || b.rating.jumlah - a.rating.jumlah,
    termurah: (a, b) => a.hargaMulai - b.hargaMulai,
  };
  res.json(hasil.sort(bandingkan[urut]));
});

async function ambilStudio(id) {
  const snap = await getDb().doc(`studios/${idDokumen(id, 'Studio')}`).get();
  if (!snap.exists) throw new Gagal(404, 'Studio nggak ketemu.');
  return { id: snap.id, ...snap.data() };
}

penyewa.get('/studios/:id', async (req, res) => {
  const { whatsapp, telepon, rooms, rating, ...s } = await ambilStudio(req.params.id);
  const [slot, aturan] = await Promise.all([slotPada(tanggalWib()), bacaAturan()]);
  const dibuka = rooms.filter((r) => r.dibuka).map(roomPublik);
  const roomKosong = s.aktif ? dibuka.filter((r) => jamMulaiKosong(s, tanggalWib(), slot(s.id, r.id), aturan).length).length : 0;
  res.json({ ...s, rooms: dibuka, roomKosong, rating: { ...rataRating(rating), perBintang: rating ?? {} } });
});

penyewa.get('/studios/:id/jadwal', async (req, res) => {
  const tanggal = cekTanggal(req.query.tanggal);
  const s = await ambilStudio(req.params.id);
  const [slot, aturan] = await Promise.all([slotPada(tanggal), bacaAturan()]);
  const [buka, tutup] = jamBukaPada(s, tanggal);
  res.json({
    tanggal, buka, tutup, durasiJam: aturan.durasiJam, maksHari: aturan.maksHari,
    rooms: s.rooms.filter((r) => r.dibuka).map((r) => {
      const isi = slot(s.id, r.id);
      const penuh = [];
      for (let j = buka; j < tutup; j++) if (waktu(tanggal, j) <= Date.now() || !slotKosong(isi?.[j])) penuh.push(j);
      return { id: r.id, nama: r.nama, tipe: r.tipe, harga: r.harga, penuh, jamMulai: s.aktif ? jamMulaiKosong(s, tanggal, isi, aturan) : [] };
    }),
  });
});

const ulasanPublik = ({ uid, laporan, disembunyikan, ...u }) => u;

penyewa.get('/studios/:id/ulasan', async (req, res) => {
  const snap = await getDb().collection('ulasan').where('studioId', '==', idDokumen(req.params.id, 'Studio')).get();
  const bintang = angkaQuery(req.query.bintang, 'bintang');
  res.json(snap.docs.map((d) => d.data())
    .filter((u) => !u.disembunyikan && (!bintang || u.bintang === bintang) && (req.query.foto !== '1' || u.foto.length))
    .sort((a, b) => b.dibuat - a.dibuat).map(ulasanPublik));
});

const KONTEN = ['syarat', 'privasi', 'faq', 'banner', 'pilihan', 'aturan'];
penyewa.get('/konten/:id', async (req, res) => {
  const id = pilihan(req.params.id, 'Konten', KONTEN);
  if (id === 'aturan') {
    const { komisi, ...aturan } = await bacaAturan();
    return res.json(aturan);
  }
  const data = (await getDb().doc(`konten/${id}`).get()).data();
  if (!data) throw new Gagal(404, 'Konten belum diisi.');
  const now = Date.now();
  if (id === 'banner') data.isi = data.isi.filter((b) => b.tampil && (b.mulai ?? 0) <= now && (b.selesai ?? Infinity) > now);
  if (id === 'faq') data.isi = data.isi.filter((f) => f.tampil);
  res.json(data);
});

// ---- Pesanan ----

const untukPenyewa = ({ catatanTim, bayarGanda, cekLagi, cair, ...b }) => ({
  ...b,
  riwayat: b.riwayat.map(({ judul, pada }) => ({ judul, pada })),
  refund: b.refund && { ...b.refund, oleh: undefined },
  qrCheckin: ['aktif', 'sedang_main'].includes(b.status) ? `${b.kode}:${b.tiket}` : null,
  bisaUbah: b.status === 'aktif' && bisaUbah(b),
  bisaBatal: b.status === 'belum_bayar' || (b.status === 'aktif' && bisaBatal(b)),
  batasUbah: batasUbah(b),
});

async function pesananku(req) {
  const b = (await bookingRef(idDokumen(req.params.kode, 'Kode booking')).get()).data();
  if (b?.uid !== req.user.uid) throw new Gagal(404, 'Booking nggak ketemu.');
  return b;
}

penyewa.get('/bookings', masuk, async (req, res) => {
  const snap = await getDb().collection('bookings').where('uid', '==', req.user.uid).get();
  res.json(snap.docs.map((d) => untukPenyewa(d.data())).sort((a, b) => b.mulai - a.mulai));
});

penyewa.post('/bookings', masuk, async (req, res) => {
  const { studioId, roomId, tanggal, jam, catatan } = req.body ?? {};
  const b = await buatBooking(req.user.uid, {
    studioId: idDokumen(studioId, 'Studio'), roomId: idDokumen(roomId, 'Room'), tanggal: cekTanggal(tanggal), jam: angka(jam, 'Jam mulai', 0, 23), catatan,
  });
  res.status(201).json(untukPenyewa(b));
});

penyewa.get('/bookings/:kode', masuk, async (req, res) => {
  const b = await pesananku(req);
  const studio = (await getDb().doc(`studios/${b.studioId}`).get()).data();
  res.json({ ...untukPenyewa(b), kontak: { whatsapp: studio?.whatsapp ?? null, telepon: studio?.telepon ?? null } });
});

const aksi = (path, jalankan) =>
  penyewa.post(`/bookings/:kode/${path}`, masuk, async (req, res) => {
    const b = await pesananku(req);
    res.json(untukPenyewa(await jalankan(b, req.body ?? {}, req)));
  });

penyewa.post('/bookings/:kode/qris', masuk, async (req, res) => {
  const b = await pesananku(req);
  res.json({ ...(await buatQris(b)), total: b.rincian.total, batasBayar: b.batasBayar });
});
aksi('cek-bayar', (b) => cekStatusBayar(b));
aksi('jadwal', (b, { tanggal, jam }) => ubahJadwal(b.kode, { tanggal, jam }));
aksi('batal', (b, { alasan, rekening }) => batalkan(b.kode, { oleh: { peran: 'penyewa', nama: null }, alasan, rekening }));
aksi('rekening', (b, rekening) => isiRekening(b.kode, rekening));
aksi('lapor-datang', (b) => laporDatang(b.kode));
if (simulasi) aksi('simulasi-bayar', (b) => simulasiBayar(b));

// ---- Ulasan ----

penyewa.post('/bookings/:kode/ulasan', masuk, async (req, res) => {
  const { kode } = await pesananku(req);
  const { foto = [] } = req.body ?? {};
  if (!Array.isArray(foto) || foto.length > 3) throw new Gagal(400, 'Foto maksimal 3.');
  const isi = { bintang: angka(req.body?.bintang, 'Bintang', 1, 5), teks: teks(req.body.teks, 'Ulasan', 500, false), foto: foto.map(cekFoto) };
  const db = getDb();
  const ulasan = await db.runTransaction(async (t) => {
    const b = (await t.get(bookingRef(kode))).data();
    if (b.status !== 'selesai') throw new Gagal(409, 'Ulasan bisa ditulis setelah sesi selesai.');
    if (b.diulas) throw new Gagal(409, 'Sesi ini sudah kamu ulas.');
    const u = {
      kode, uid: b.uid, nama: req.user.nama, studioId: b.studioId, studioNama: b.studioNama, roomNama: b.roomNama, tipe: b.tipe,
      tanggal: b.tanggal, ...isi, dibuat: Date.now(), balasan: null, laporan: [], disembunyikan: null,
    };
    t.create(db.doc(`ulasan/${kode}`), u);
    t.update(bookingRef(kode), { diulas: true });
    t.update(db.doc(`studios/${b.studioId}`), { [`rating.${u.bintang}`]: FieldValue.increment(1) });
    kabari(t, `studios/${b.studioId}`, `Ulasan baru, bintang ${u.bintang}`, `${u.nama} · ${u.tipe} Room`, kode);
    return u;
  });
  res.status(201).json(ulasan);
});

penyewa.get('/ulasan', masuk, async (req, res) => {
  const snap = await getDb().collection('ulasan').where('uid', '==', req.user.uid).get();
  res.json(snap.docs.map((d) => d.data()).sort((a, b) => b.dibuat - a.dibuat).map(({ laporan, ...u }) => u));
});

export const ALASAN_LAPOR = ['Promosi atau spam', 'Kata kasar', 'Bukan soal studio ini', 'Alasan lain'];
export async function laporkanUlasan(kode, pelapor, alasan) {
  const db = getDb();
  await db.runTransaction(async (t) => {
    const ref = db.doc(`ulasan/${idDokumen(kode, 'Ulasan')}`);
    const u = (await t.get(ref)).data();
    if (!u || u.disembunyikan) throw new Gagal(404, 'Ulasan nggak ketemu.');
    if (u.laporan.some((l) => l.pelapor === pelapor)) return;
    t.update(ref, { laporan: [...u.laporan, { pelapor, alasan: pilihan(alasan, 'Alasan', ALASAN_LAPOR), pada: Date.now() }], dilaporkan: true });
  });
}
penyewa.post('/ulasan/:kode/lapor', masuk, async (req, res) => {
  await laporkanUlasan(req.params.kode, req.user.uid, req.body?.alasan);
  res.json({ ok: true });
});

// ---- Bantuan ----

const percakapan = () => getDb().collection('percakapan');

penyewa.get('/bantuan', masukMeskiDiblokir, async (req, res) => {
  const snap = await percakapan().where('uid', '==', req.user.uid).get();
  res.json(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.diubah - a.diubah));
});

penyewa.post('/bantuan', masukMeskiDiblokir, async (req, res) => {
  const { topik, pesan, kode } = req.body ?? {};
  if (kode && (await bookingRef(idDokumen(kode, 'Kode booking')).get()).data()?.uid !== req.user.uid) throw new Gagal(404, 'Booking nggak ketemu.');
  const now = Date.now();
  const isi = {
    uid: req.user.uid, nama: req.user.nama, email: req.user.email, kode: kode || null, status: 'belum_dibalas', petugas: null, dibuat: now, diubah: now,
    topik: pilihan(topik, 'Topik', ['Pembayaran', 'Refund', 'Jadwal', 'Akun', 'Lainnya']),
    pesan: [{ dari: 'penyewa', nama: req.user.nama, teks: teks(pesan, 'Pertanyaan', 1000), pada: now }],
  };
  const { id } = await percakapan().add(isi);
  res.status(201).json({ id, ...isi });
});

penyewa.post('/bantuan/:id/pesan', masukMeskiDiblokir, async (req, res) => {
  const ref = percakapan().doc(idDokumen(req.params.id, 'Percakapan'));
  const p = (await ref.get()).data();
  if (p?.uid !== req.user.uid) throw new Gagal(404, 'Percakapan nggak ketemu.');
  if (p.pesan.length >= 200) throw new Gagal(409, 'Percakapan ini sudah penuh. Kirim pertanyaan baru, ya.');
  const now = Date.now();
  await ref.update({
    status: 'belum_dibalas', diubah: now,
    pesan: FieldValue.arrayUnion({ dari: 'penyewa', nama: req.user.nama, teks: teks(req.body?.pesan, 'Pesan', 1000), pada: now }),
  });
  res.json({ ok: true });
});

// ---- Hapus akun ----

penyewa.delete('/akun', masuk, async (req, res) => {
  baruMasuk(req);
  const { uid } = req.user;
  const db = getDb();
  const bookings = (await db.collection('bookings').where('uid', '==', uid).get()).docs.map((d) => d.data());
  if (bookings.some((b) => (b.refund && b.refund.status !== 'terkirim') || b.bayarTelat?.status === 'dicek')) {
    throw new Gagal(409, 'Masih ada refund yang belum selesai. Hapus akun setelah uangnya masuk, ya.');
  }
  for (const b of bookings) await lepasDariAkun(b.kode);
  for (const { ref } of (await db.collection('ulasan').where('uid', '==', uid).get()).docs) await hapusUlasan(ref);
  const batch = db.batch();
  (await percakapan().where('uid', '==', uid).get()).docs.forEach((d) => batch.delete(d.ref));
  ['verifikasi', 'email', 'sandi'].forEach((k) => batch.delete(db.doc(`kode/${k}_${uid}`)));
  batch.delete(db.doc(`staf/${uid}`));
  batch.create(db.collection('akunDihapus').doc(), { alasan: teks(req.body?.alasan, 'Alasan', 200, false) || null, pada: Date.now() });
  await batch.commit();
  await auth().deleteUser(uid).catch((err) => { if (err.code !== 'auth/user-not-found') throw err; });
  await db.recursiveDelete(db.doc(`users/${uid}`));
  res.json({ ok: true });
});

const hapusUlasan = (ref) =>
  getDb().runTransaction(async (t) => {
    const u = (await t.get(ref)).data();
    if (!u) return;
    t.delete(ref);
    if (!u.disembunyikan) t.update(getDb().doc(`studios/${u.studioId}`), { [`rating.${u.bintang}`]: FieldValue.increment(-1) });
  });
