import { getDb } from './firebase.js';
import { kabari } from './kabar.js';
import { Gagal, cekRekening, idDokumen, pilihan, rupiah, seninDari, tambahHari, tanggalWib, teks } from './aturan.js';

const db = () => getDb();
const rekeningRef = (studioId) => db().doc(`rekening/${studioId}`);
const TIM = 'tim/senada';
const ALASAN_TOLAK = ['Nama pemilik nggak cocok', 'Rekening tidak aktif', 'Bukti kurang jelas'];

const samar = (r) => r && { bank: r.bank, akhir: r.nomor.slice(-3), nama: r.nama, status: r.status, alasan: r.alasan ?? null };
const hariMingguLalu = () => tambahHari(seninDari(tanggalWib()), -1);

// Belum dicairkan, termasuk sisa minggu lalu yang pencairannya sempat ditahan.
const belumCair = (studioId) => {
  const query = db().collection('bookings').where('cair', 'in', ['belum', 'potong']);
  return studioId ? query.where('studioId', '==', studioId) : query;
};

function jumlahkan(bookings) {
  const h = { sesi: 0, sewa: 0, komisi: 0, potongan: 0, perTipe: {}, perRoom: {} };
  for (const { cair, tipe, roomNama, rincian: { sewa, komisi } } of bookings) {
    if (cair === 'potong') {
      h.potongan += sewa - komisi;
      continue;
    }
    h.sesi++;
    h.sewa += sewa;
    h.komisi += komisi;
    h.perTipe[tipe] = { sesi: (h.perTipe[tipe]?.sesi ?? 0) + 1, sewa: (h.perTipe[tipe]?.sewa ?? 0) + sewa };
    h.perRoom[roomNama] = (h.perRoom[roomNama] ?? 0) + 1;
  }
  return { ...h, dibayar: h.sewa - h.komisi - h.potongan };
}

const sampaiTanggal = (snap, sampai) => snap.docs.map((d) => d.data()).filter((b) => b.tanggal <= sampai);
const statusCair = (hitungan, rekening) => {
  if (hitungan.dibayar <= 0) return 'nihil'; // potongannya terbawa ke pencairan berikutnya
  if (!rekening) return 'belum_ada_rekening';
  return rekening.status === 'cocok' ? 'siap' : 'cek_rekening';
};

export async function daftarPencairan() {
  const sampai = hariMingguLalu();
  const perStudio = Map.groupBy(sampaiTanggal(await belumCair().get(), sampai), (b) => b.studioId);
  const studio = await Promise.all([...perStudio].map(async ([studioId, bookings]) => {
    const rekening = (await rekeningRef(studioId).get()).data();
    const { perRoom, ...hitungan } = jumlahkan(bookings);
    return { studioId, studioNama: bookings[0].studioNama, ...hitungan, rekening: samar(rekening) ?? null, status: statusCair(hitungan, rekening) };
  }));
  return { dari: seninDari(sampai), sampai, studio: studio.sort((a, b) => b.dibayar - a.dibayar) };
}

// daftar: [{ studioId, dibayar }] persis seperti yang dilihat di layar, supaya yang disetujui tidak berubah diam-diam.
// Tiap studio transaksi sendiri: yang satu gagal tidak membatalkan yang lain.
export async function setujuiPencairan(daftar, oleh) {
  if (!Array.isArray(daftar) || !daftar.length || daftar.length > 100) throw new Gagal(400, 'Pilih studio yang mau dicairkan.');
  const sampai = hariMingguLalu();
  const hasil = [];
  for (const { studioId, dibayar } of daftar.map((d) => ({ studioId: idDokumen(d?.studioId, 'Studio'), dibayar: d.dibayar }))) {
    try {
      hasil.push({ studioId, ...(await cairkan(studioId, dibayar, sampai, oleh)) });
    } catch (err) {
      if (!(err instanceof Gagal)) console.error(`Pencairan ${studioId}:`, err);
      hasil.push({ studioId, error: err instanceof Gagal ? err.message : 'Gagal diproses. Muat ulang, lalu coba lagi.' });
    }
  }
  return hasil;
}

const cairkan = (studioId, dibayar, sampai, oleh) =>
  db().runTransaction(async (t) => {
    const rekening = (await t.get(rekeningRef(studioId))).data();
    const bookings = sampaiTanggal(await t.get(belumCair(studioId)), sampai);
    const { perRoom, ...hitungan } = jumlahkan(bookings);
    if (hitungan.dibayar !== dibayar) throw new Gagal(409, 'Jumlahnya sudah berubah. Muat ulang dulu, ya.');
    if (statusCair(hitungan, rekening) !== 'siap') throw new Gagal(409, 'Rekeningnya belum cocok atau nggak ada yang perlu dibayar.');
    const ref = db().collection('pencairan').doc();
    const { bank, nomor, nama } = rekening;
    const dari = seninDari(bookings.map((b) => b.tanggal).sort()[0]);
    t.create(ref, { studioId, studioNama: bookings[0].studioNama, dari, sampai, ...hitungan, rekening: { bank, nomor, nama }, status: 'terkirim', alasan: null, oleh, dikirimPada: Date.now() });
    bookings.forEach((b) => t.update(db().doc(`bookings/${b.kode}`), { cair: ref.id }));
    kabari(t, `studios/${studioId}`, 'Pencairan terkirim', `Sesi sampai ${sampai}, ${rupiah(dibayar)}`);
    return { id: ref.id, dibayar, rekening: { bank, nomor, nama } };
  });

// Uangnya ditransfer tim di luar sistem. Kalau bank menolak: gagal, lalu kirim ulang ke rekening yang sudah cocok.
export const ubahPencairan = (id, { aksi, alasan }, oleh) => {
  pilihan(aksi, 'Aksi', ['gagal', 'kirim_ulang']);
  return db().runTransaction(async (t) => {
    const ref = db().doc(`pencairan/${id}`);
    const p = (await t.get(ref)).data();
    if (!p) throw new Gagal(404, 'Pencairan nggak ketemu.');
    if (p.status !== (aksi === 'gagal' ? 'terkirim' : 'gagal')) throw new Gagal(409, 'Status pencairan ini sudah berubah.');
    if (aksi === 'gagal') {
      t.update(ref, { status: 'gagal', alasan: teks(alasan, 'Alasan', 200) });
      kabari(t, `studios/${p.studioId}`, 'Pencairan gagal dikirim', `Sesi sampai ${p.sampai}, ${rupiah(p.dibayar)}. Cek rekeningmu masih aktif.`);
      return { status: 'gagal' };
    }
    const r = (await t.get(rekeningRef(p.studioId))).data();
    if (r?.status !== 'cocok') throw new Gagal(409, 'Rekening studionya belum cocok.');
    const rekening = { bank: r.bank, nomor: r.nomor, nama: r.nama };
    t.update(ref, { status: 'terkirim', alasan: null, rekening, oleh, dikirimPada: Date.now() });
    kabari(t, `studios/${p.studioId}`, 'Pencairan terkirim', `Sesi sampai ${p.sampai}, ${rupiah(p.dibayar)}`);
    return { status: 'terkirim', rekening };
  });
};

export const riwayatPencairan = async () =>
  (await db().collection('pencairan').orderBy('dikirimPada', 'desc').limit(200).get()).docs.map((d) => ({ id: d.id, ...d.data() }));

export async function ajukanRekening(studioId, isi) {
  const baru = { ...cekRekening(isi), status: 'dicek', alasan: null, diajukanPada: Date.now() };
  await db().runTransaction(async (t) => {
    const [lama, studio] = await t.getAll(rekeningRef(studioId), db().doc(`studios/${studioId}`));
    const { bank, nomor, nama } = lama.data() ?? {};
    t.set(rekeningRef(studioId), { ...baru, studioNama: studio.data().nama, pengelola: studio.data().pengelola, lama: nomor ? { bank, nomor, nama } : null });
    kabari(t, TIM, 'Rekening mitra perlu diperiksa', studio.data().nama);
  });
  return samar(baru);
}

// nomor ikut dikirim supaya rekening yang diganti saat sedang diperiksa tidak ikut disetujui.
export const periksaRekening = (studioId, { cocok, nomor, alasan }, oleh) =>
  db().runTransaction(async (t) => {
    const ref = rekeningRef(studioId);
    const r = (await t.get(ref)).data();
    if (r?.status !== 'dicek' || r.nomor !== nomor) throw new Gagal(409, 'Rekening ini sudah berubah. Muat ulang dulu, ya.');
    const ditolak = cocok === true ? null : pilihan(alasan, 'Alasan', ALASAN_TOLAK);
    t.update(ref, { status: ditolak ? 'ditolak' : 'cocok', alasan: ditolak, diperiksa: { oleh, pada: Date.now() } });
    kabari(t, `studios/${studioId}`, ditolak ? 'Rekening ditolak tim Senada' : 'Rekening sudah cocok', ditolak ?? 'Dipakai mulai pencairan berikutnya.');
  });

// Satu bulan = minggu-minggu yang hari Minggunya jatuh di bulan itu, sama seperti di desain.
export async function pendapatan(studioId, bulan = tambahHari(seninDari(tanggalWib()), 6).slice(0, 7)) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(bulan)) throw new Gagal(400, 'Bulan harus berformat YYYY-MM.');
  const milik = (query) => query.where('studioId', '==', studioId).get();
  const [ini, sebelum, cairSnap, belum, rek] = await Promise.all([
    milik(db().collection('bookings').where('bulan', '==', bulan)),
    milik(db().collection('bookings').where('bulan', '==', tambahHari(`${bulan}-01`, -1).slice(0, 7))),
    milik(db().collection('pencairan')),
    belumCair(studioId).get(),
    rekeningRef(studioId).get(),
  ]);
  const pencairan = cairSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const statusPer = new Map(pencairan.map((p) => [p.id, p.status]));
  const rekening = samar(rek.data()) ?? null;
  const dihitung = [...ini.docs, ...sebelum.docs].map((d) => d.data()).filter((b) => ['selesai', 'tidak_datang'].includes(b.status));
  const perMinggu = Map.groupBy(dihitung, (b) => seninDari(b.tanggal));
  const minggu = [...perMinggu].filter(([dari]) => tambahHari(dari, 6).startsWith(bulan)).sort(([a], [b]) => b.localeCompare(a)).map(([dari, bookings]) => {
    const { potongan, dibayar, ...h } = jumlahkan(bookings);
    const status = new Set(bookings.map((b) => statusPer.get(b.cair) ?? (rekening?.status === 'cocok' ? 'menunggu' : 'ditahan')));
    return { dari, sampai: tambahHari(dari, 6), ...h, diterima: h.sewa - h.komisi, status: ['gagal', 'ditahan', 'menunggu', 'terkirim'].find((s) => status.has(s)) };
  });
  const total = (k) => minggu.reduce((n, m) => n + m[k], 0);
  const akhirMinggu = tambahHari(seninDari(tanggalWib()), 6);
  const { sesi, potongan, dibayar } = jumlahkan(sampaiTanggal(belum, akhirMinggu));
  return {
    bulan, sewa: total('sewa'), komisi: total('komisi'), diterima: total('diterima'), minggu, rekening,
    berikutnya: { sesi, potongan, dibayar, dikirim: tambahHari(akhirMinggu, 1) },
    pencairan: pencairan.sort((a, b) => b.dikirimPada - a.dikirimPada).map(({ rekening: r, oleh, ...p }) => ({ ...p, rekening: { bank: r.bank, akhir: r.nomor.slice(-3) } })),
  };
}
