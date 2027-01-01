import { randomBytes } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getDb } from './firebase.js';
import { kabari, kabariPenyewa } from './kabar.js';
import {
  ATURAN_AWAL, Gagal, JAM, MENIT, batasTelat, batasUbah, bisaBatal, bisaUbah, cekJadwal, cekRekening, hitungBiaya,
  jamSesi, jamTeks, namaCocok, rupiah, slotKosong, tambahHariKerja, tanggalWib, teks, waktu,
} from './aturan.js';

const hapus = FieldValue.delete();
const TIM = 'tim/senada';
const tiketBaru = () => randomBytes(9).toString('base64url');
const catat = (b, judul, oleh = null) => [...b.riwayat, { judul, oleh, pada: Date.now() }];
const jadwalTeks = (b) => `${b.tanggal} jam ${jamTeks(b.jam)}–${jamTeks(b.jam + b.aturan.durasiJam)}`;

export const bookingRef = (kode) => getDb().collection('bookings').doc(kode);
export const slotRef = (studioId, roomId, tanggal) => getDb().collection('slots').doc(`${studioId}_${roomId}_${tanggal}`);
const slotMilik = (b) => slotRef(b.studioId, b.roomId, b.tanggal);

export async function bacaAturan(t) {
  const ref = getDb().doc('konten/aturan');
  const snap = await (t ? t.get(ref) : ref.get());
  return { ...ATURAN_AWAL, ...snap.data() };
}

function tulisSlot(t, b, jam) {
  if (Object.keys(jam).length === 0) return; // merge dengan map kosong akan menghapus jadwal sehari penuh
  t.set(slotMilik(b), { studioId: b.studioId, roomId: b.roomId, tanggal: b.tanggal, jam }, { merge: true });
}

const isiSlot = (b, sampai = null) =>
  Object.fromEntries(jamSesi(b.jam, b.aturan.durasiJam).map((j) => [j, { kode: b.kode, sampai, alasan: null }]));

// Jam yang sudah diambil booking lain jangan ikut terlepas.
const kosongkan = (b, isi) =>
  Object.fromEntries(jamSesi(b.jam, b.aturan.durasiJam).filter((j) => isi?.[j]?.kode === b.kode).map((j) => [j, hapus]));

const kosongUntuk = (b, isi) =>
  jamSesi(b.jam, b.aturan.durasiJam).every((j) => slotKosong(isi?.[j]) || isi[j].kode === b.kode);

const jadwalCek = (b, now = Date.now()) => {
  const pengingat = b.mulai - 2 * JAM;
  return pengingat > now ? pengingat : b.selesai;
};

// Semua perubahan status lewat sini: baca booking, penyewa, dan slot dulu, baru `ubah` menulis.
// `ubah` mengembalikan field yang berubah, atau null kalau tidak ada yang perlu diubah.
async function ubahBooking(kode, ubah) {
  const db = getDb();
  return db.runTransaction(async (t) => {
    const ref = bookingRef(kode);
    const snap = await t.get(ref);
    if (!snap.exists) throw new Gagal(404, 'Booking nggak ketemu.');
    const b = snap.data();
    const [userSnap, slotSnap] = await t.getAll(db.doc(`users/${b.uid}`), slotMilik(b));
    const perubahan = await ubah({ t, b, user: userSnap.data(), slot: slotSnap.data()?.jam });
    if (!perubahan) return b;
    t.update(ref, perubahan);
    return Object.fromEntries(Object.entries({ ...b, ...perubahan }).filter(([, v]) => v !== hapus));
  });
}

const harus = (b, ...status) => {
  if (!status.includes(b.status)) throw new Gagal(409, 'Status booking ini sudah berubah. Muat ulang dulu, ya.', { status: b.status });
};

export async function buatBooking(uid, { studioId, roomId, tanggal, jam, catatan }) {
  const db = getDb();
  catatan = teks(catatan, 'Catatan', 200, false);
  return db.runTransaction(async (t) => {
    const aturan = await bacaAturan(t);
    const [studioSnap, userSnap] = await t.getAll(db.doc(`studios/${studioId}`), db.doc(`users/${uid}`));
    const studio = studioSnap.data();
    const room = studio?.rooms.find((r) => r.id === roomId);
    if (!room) throw new Gagal(404, 'Studio atau room nggak ketemu.');
    cekJadwal(studio, room, tanggal, jam, aturan);

    const slotSnap = await t.get(slotRef(studioId, roomId, tanggal));
    const ddmm = tanggal.slice(8, 10) + tanggal.slice(5, 7);
    const nomorRef = db.doc(`nomor/${ddmm}`);
    const nomor = ((await t.get(nomorRef)).data()?.terakhir ?? 0) + 1;
    const belum = await t.get(db.collection('bookings').where('uid', '==', uid).where('status', '==', 'belum_bayar'));
    const now = Date.now();
    // Mencegah satu akun menahan banyak slot, sekaligus pencetan ganda.
    const tertahan = belum.docs.find((d) => d.data().batasBayar > now);
    if (tertahan) throw new Gagal(409, 'Masih ada booking yang belum kamu bayar.', { kode: tertahan.id });

    const user = userSnap.data();
    const mulai = waktu(tanggal, jam);
    const batasBayar = now + aturan.batasBayarMenit * MENIT;
    const b = {
      kode: `SND-${ddmm}-${String(nomor).padStart(3, '0')}`,
      uid, nama: user.nama, email: user.email, noHp: user.noHp ?? '',
      studioId, studioNama: studio.nama, area: studio.area, kota: studio.kota, alamat: studio.alamat,
      roomId, roomNama: room.nama, tipe: room.tipe,
      tanggal, bulan: tanggal.slice(0, 7), jam, mulai, selesai: mulai + aturan.durasiJam * JAM,
      catatan, aturan, rincian: hitungBiaya(room.harga, aturan),
      status: 'belum_bayar', tiket: tiketBaru(), dibuat: now, batasBayar, cekLagi: batasBayar,
      riwayat: [{ judul: 'Booking dibuat', oleh: null, pada: now }],
    };
    if (!kosongUntuk(b, slotSnap.data()?.jam)) throw new Gagal(409, 'Slot ini baru saja terisi. Pilih jam lain, ya.', { slotTerisi: true });
    t.set(nomorRef, { terakhir: nomor });
    tulisSlot(t, b, isiSlot(b, batasBayar));
    t.create(bookingRef(b.kode), b);
    kabariPenyewa(t, user, b, 'pembayaran', 'Menunggu pembayaran', `Bayar dalam ${aturan.batasBayarMenit} menit biar slot kamu nggak dilepas.`);
    return b;
  });
}

export const simpanQris = (kode, qris) =>
  ubahBooking(kode, ({ b }) => {
    harus(b, 'belum_bayar');
    return { qris };
  });

// Dipanggil saat uang masuk. Aman dipanggil berulang untuk transaksi yang sama.
export function terimaBayar(kode, { id, jumlah, pada }) {
  return ubahBooking(kode, ({ t, b, user, slot }) => {
    if ([b.idTransaksi, b.bayarTelat?.id].includes(id) || b.bayarGanda?.some((g) => g.id === id)) return null;
    if (b.idTransaksi || b.bayarTelat) {
      kabari(t, TIM, 'Pembayaran ganda', `${kode} dibayar dua kali, ${rupiah(jumlah)}.`, kode);
      return { bayarGanda: [...(b.bayarGanda ?? []), { id, jumlah, pada }] };
    }
    const slotMasihMilik = jamSesi(b.jam, b.aturan.durasiJam).every((j) => slot?.[j]?.kode === kode);
    if (b.status === 'belum_bayar' && pada <= b.batasBayar && jumlah === b.rincian.total && slotMasihMilik) {
      return aktifkan(t, b, user, { id, pada });
    }
    kabari(t, TIM, '1 pembayaran perlu dicocokkan', `${kode} · ${rupiah(jumlah)}`, kode);
    kabariPenyewa(t, user, b, 'pembayaran', 'Pembayaranmu lagi dicek', 'Biasanya selesai dalam 15 menit. Jangan bayar dua kali.');
    if (b.status === 'belum_bayar') tulisSlot(t, b, kosongkan(b, slot));
    return {
      status: b.status === 'belum_bayar' ? 'kedaluwarsa' : b.status,
      bayarTelat: { id, jumlah, pada, status: 'dicek' },
      cekLagi: hapus,
      riwayat: catat(b, 'Uang masuk setelah slot dilepas'),
    };
  });
}

function aktifkan(t, b, user, { id, pada }) {
  tulisSlot(t, b, isiSlot(b));
  kabariPenyewa(t, user, b, 'pembayaran', 'Pembayaran berhasil', `Booking ${b.kode} di ${b.studioNama} sudah dikonfirmasi untuk ${jadwalTeks(b)}.`, true);
  kabari(t, `studios/${b.studioId}`, 'Booking baru', `${b.nama} · ${b.kode}`, b.kode);
  return { status: 'aktif', idTransaksi: id, dibayarPada: pada, cekLagi: jadwalCek(b), riwayat: catat(b, 'Pembayaran QRIS berhasil') };
}

export function cocokkan(kode, keputusan, oleh) {
  return ubahBooking(kode, ({ t, b, user, slot }) => {
    if (b.bayarTelat?.status !== 'dicek') throw new Gagal(409, 'Pembayaran ini sudah diputuskan.');
    const bayarTelat = { ...b.bayarTelat, status: keputusan, oleh };
    if (keputusan === 'aktifkan') {
      if (b.mulai <= Date.now() || !kosongUntuk(b, slot)) throw new Gagal(409, 'Slotnya sudah lewat atau diambil orang lain. Kembalikan uangnya.');
      if (b.bayarTelat.jumlah !== b.rincian.total) throw new Gagal(409, 'Jumlah uangnya nggak sama dengan total booking.');
      return { ...aktifkan(t, b, user, b.bayarTelat), bayarTelat };
    }
    kabariPenyewa(t, user, b, 'perubahan', 'Isi rekening buat refund', `Slotnya sudah dilepas. ${rupiah(b.bayarTelat.jumlah)} kembali penuh setelah rekeningnya diisi.`, true);
    return {
      status: 'dibatalkan', bayarTelat,
      refund: { jumlah: b.bayarTelat.jumlah, alasan: 'Pembayaran telat', status: 'menunggu_rekening', dimintaPada: Date.now() },
      riwayat: catat(b, 'Pembayaran telat dikembalikan', oleh),
    };
  });
}

function rekeningRefund(refund, rekening, namaAkun) {
  const cocok = namaCocok(rekening.nama, namaAkun);
  return {
    ...refund, rekening,
    status: cocok ? 'menunggu' : 'ditahan',
    masalah: cocok ? null : 'Nama pemilik rekening beda dengan nama di akunmu.',
    batasKirim: cocok ? tambahHariKerja(tanggalWib(), 7) : null,
  };
}

// oleh: { peran: 'penyewa' | 'studio' | 'tim', nama }. penuh: biaya layanan dan aplikasi ikut dikembalikan.
export function batalkan(kode, { oleh, alasan, rekening, penuh = false }) {
  alasan = teks(alasan, 'Alasan', 200, oleh.peran !== 'penyewa');
  return ubahBooking(kode, ({ t, b, user, slot }) => {
    harus(b, ...(oleh.peran === 'studio' ? ['aktif'] : ['belum_bayar', 'aktif']));
    tulisSlot(t, b, kosongkan(b, slot));
    const riwayat = catat(b, `Dibatalkan ${oleh.peran}`, oleh.nama);
    if (b.status === 'belum_bayar') {
      if (oleh.peran !== 'penyewa') kabariPenyewa(t, user, b, 'perubahan', 'Booking dibatalkan', `Booking ${kode} dibatalkan. Kamu belum bayar, jadi nggak ada biaya.`);
      return { status: 'dibatalkan', cekLagi: hapus, riwayat };
    }
    const { sewa, ppn, total } = b.rincian;
    let refund = { jumlah: penuh ? total : sewa + ppn, alasan, status: 'menunggu_rekening', dimintaPada: Date.now() };
    if (oleh.peran === 'penyewa') {
      if (!bisaBatal(b)) throw new Gagal(409, `Batas batal pesanan ini ${batasUbah(b)}.`);
      refund = rekeningRefund(refund, cekRekening(rekening), b.nama);
      const isi = refund.status === 'menunggu' ? `${rupiah(refund.jumlah)} balik ke rekening kamu dalam 3–7 hari kerja.` : `${refund.masalah} Perbaiki biar refund bisa dikirim.`;
      kabariPenyewa(t, user, b, 'perubahan', refund.status === 'menunggu' ? 'Pesanan dibatalkan' : 'Rekening refund belum cocok', isi, true);
      if (refund.status === 'menunggu') kabari(t, TIM, 'Refund baru masuk', `${kode} · ${b.nama}`, kode);
      kabari(t, `studios/${b.studioId}`, 'Booking dibatalkan penyewa', `${b.nama} · ${kode}`, kode);
    } else {
      const siapa = oleh.peran === 'studio' ? 'Booking dibatalkan studio' : 'Booking dibatalkan';
      kabariPenyewa(t, user, b, 'perubahan', siapa, `${b.studioNama}, ${jadwalTeks(b)}. Isi rekening biar ${rupiah(refund.jumlah)} kembali.`, true);
      if (oleh.peran === 'tim') kabari(t, `studios/${b.studioId}`, 'Booking dibatalkan tim Senada', `${b.nama} · ${kode}`, kode);
    }
    return { status: 'dibatalkan', refund, cekLagi: hapus, riwayat };
  });
}

export function isiRekening(kode, rekening) {
  rekening = cekRekening(rekening);
  return ubahBooking(kode, ({ t, b, user }) => {
    if (!['menunggu_rekening', 'ditahan'].includes(b.refund?.status)) throw new Gagal(409, 'Rekening refund ini nggak perlu diisi lagi.');
    const refund = rekeningRefund(b.refund, rekening, b.nama);
    if (refund.status === 'menunggu') {
      kabari(t, TIM, 'Refund baru masuk', `${kode} · ${b.nama}`, kode);
      kabariPenyewa(t, user, b, 'perubahan', 'Refund lagi diproses', `${rupiah(refund.jumlah)} masuk ke rekening kamu dalam 3–7 hari kerja.`, true);
    }
    return { refund };
  });
}

// Uangnya ditransfer tim Senada di luar sistem, backend mencatat hasilnya.
export function prosesRefund(kode, { aksi, alasan }, oleh) {
  const boleh = { kirim: ['menunggu', 'gagal'], gagal: ['terkirim'], perbaiki: ['menunggu', 'gagal'], ingatkan: ['menunggu_rekening', 'ditahan'] };
  if (!Object.hasOwn(boleh, aksi ?? '')) throw new Gagal(400, `Aksi harus salah satu dari: ${Object.keys(boleh).join(', ')}.`);
  alasan = teks(alasan, 'Alasan', 200, aksi === 'gagal' || aksi === 'perbaiki');
  return ubahBooking(kode, ({ t, b, user }) => {
    if (!boleh[aksi].includes(b.refund?.status)) throw new Gagal(409, 'Status refund ini sudah berubah.', { status: b.refund?.status });
    const uang = rupiah(b.refund.jumlah);
    if (aksi === 'kirim') {
      kabariPenyewa(t, user, b, 'perubahan', 'Refund sudah dikirim', `${uang} dari booking ${kode} dikirim ke rekening kamu.`, true);
      return { refund: { ...b.refund, status: 'terkirim', masalah: null, dikirimPada: Date.now(), oleh }, riwayat: catat(b, 'Refund dikirim', oleh) };
    }
    if (aksi === 'gagal') return { refund: { ...b.refund, status: 'gagal', masalah: alasan }, riwayat: catat(b, 'Refund gagal kirim', oleh) };
    if (aksi === 'perbaiki') {
      kabariPenyewa(t, user, b, 'perubahan', 'Rekening refund belum cocok', `${alasan} Perbaiki biar refund bisa dikirim.`, true);
      return { refund: { ...b.refund, status: 'ditahan', masalah: alasan, batasKirim: null }, riwayat: catat(b, 'Diminta memperbaiki rekening', oleh) };
    }
    kabariPenyewa(t, user, b, 'perubahan', 'Rekening refund ditunggu', `Isi rekening yang cocok biar ${uang} bisa dikirim.`, true);
    return { refund: { ...b.refund, diingatkanPada: Date.now() } };
  });
}

// Pindah jam di room yang sama, jadi harganya tetap. Tiket lama otomatis tidak berlaku.
export function ubahJadwal(kode, { tanggal, jam }, oleh = null) {
  return ubahBooking(kode, async ({ t, b, user, slot }) => {
    harus(b, 'aktif');
    if (!oleh && !bisaUbah(b)) throw new Gagal(409, `Batas ubah jadwal pesanan ini ${batasUbah(b)}.`);
    if (b.mulai <= Date.now()) throw new Gagal(409, 'Sesinya sudah mulai.');
    const studio = (await t.get(getDb().doc(`studios/${b.studioId}`))).data();
    cekJadwal(studio, studio?.rooms.find((r) => r.id === b.roomId), tanggal, jam, { ...b.aturan, maksHari: (await bacaAturan(t)).maksHari });
    const mulai = waktu(tanggal, jam);
    const baru = { ...b, tanggal, bulan: tanggal.slice(0, 7), jam, mulai, selesai: mulai + b.aturan.durasiJam * JAM };
    const samaHari = tanggal === b.tanggal;
    const slotBaru = samaHari ? slot : (await t.get(slotMilik(baru))).data()?.jam;
    if (!kosongUntuk(baru, slotBaru)) throw new Gagal(409, 'Slot ini baru saja terisi. Pilih jam lain, ya.', { slotTerisi: true });
    if (samaHari) tulisSlot(t, b, { ...kosongkan(b, slot), ...isiSlot(baru) });
    else {
      tulisSlot(t, b, kosongkan(b, slot));
      tulisSlot(t, baru, isiSlot(baru));
    }
    kabariPenyewa(t, user, b, 'perubahan', oleh ? 'Jadwal diubah tim Senada' : 'Jadwal sudah diubah', `Booking di ${b.studioNama} pindah ke ${jadwalTeks(baru)}.`, true);
    kabari(t, `studios/${b.studioId}`, 'Jadwal booking diubah', `${b.nama} · ${jadwalTeks(baru)}`, kode);
    const { bulan, selesai } = baru;
    return { tanggal, bulan, jam, mulai, selesai, tiket: tiketBaru(), cekLagi: jadwalCek(baru), riwayat: catat(b, `Jadwal diubah ke ${jadwalTeks(baru)}`, oleh) };
  });
}

export function tiketUlang(kode, oleh) {
  return ubahBooking(kode, ({ t, b, user }) => {
    harus(b, 'aktif');
    kabariPenyewa(t, user, b, 'pembayaran', 'E-ticket kamu', `Booking ${kode} di ${b.studioNama}, ${jadwalTeks(b)}. Buka QR-nya di Detail Pesanan.`, true);
    return { riwayat: catat(b, 'E-ticket dikirim ulang', oleh) };
  });
}

// Alasan sebuah tiket belum bisa dipakai, atau null kalau cocok. `paksa` boleh untuk yang telat saja.
export function masalahCheckin(b, tiket, now = Date.now()) {
  if (tiket !== undefined && tiket !== b.tiket) return { sebab: 'tiket_lama', pesan: 'E-ticket ini sudah nggak berlaku. Minta penyewa buka yang terbaru di Detail Pesanan.' };
  const perStatus = {
    belum_bayar: 'Booking ini belum dibayar.', kedaluwarsa: 'Booking ini belum dibayar.', dibatalkan: 'Booking ini sudah dibatalkan.',
    sedang_main: 'E-ticket ini sudah dipakai.', selesai: 'E-ticket ini sudah dipakai.', tidak_datang: 'Penyewa sudah ditandai tidak datang.',
  }[b.status];
  if (perStatus) return { sebab: b.status, pesan: perStatus };
  if (b.tanggal !== tanggalWib(now)) return { sebab: 'salah_hari', pesan: `E-ticket ini untuk ${jadwalTeks(b)}.` };
  if (now < b.mulai - 30 * MENIT) return { sebab: 'terlalu_awal', pesan: `Check-in dibuka 30 menit sebelum ${jamTeks(b.jam)}.` };
  if (now >= b.selesai) return { sebab: 'lewat', pesan: 'Sesinya sudah lewat.' };
  if (now > batasTelat(b)) return { sebab: 'telat', pesan: 'Lewat batas telat.', bisaDipaksa: true };
  return null;
}

export function checkin(kode, { tiket, paksa }, oleh) {
  return ubahBooking(kode, ({ b }) => {
    const masalah = masalahCheckin(b, tiket);
    if (masalah && !(masalah.bisaDipaksa && paksa === true)) throw new Gagal(409, masalah.pesan, masalah);
    return { status: 'sedang_main', checkinPada: Date.now(), cekLagi: b.selesai, riwayat: catat(b, 'Check-in', oleh) };
  });
}

// cair: 'belum' = sewanya menunggu dicairkan, id pencairan = sudah, 'potong' = terlanjur dicairkan dan harus ditarik lagi.
const selesaikan = (b, oleh) => ({ status: 'selesai', cair: b.cair ?? 'belum', cekLagi: b.selesai + 2 * JAM, riwayat: catat(b, 'Sesi selesai', oleh) });

export const selesaikanSesi = (kode, oleh) =>
  ubahBooking(kode, ({ b }) => {
    harus(b, 'sedang_main');
    return selesaikan(b, oleh);
  });

export function tandaiTidakDatang(kode, oleh) {
  return ubahBooking(kode, ({ t, b, user, slot }) => {
    harus(b, 'aktif');
    if (Date.now() <= batasTelat(b)) throw new Gagal(409, 'Bisa ditandai setelah batas telat lewat.');
    tulisSlot(t, b, kosongkan(b, slot));
    kabariPenyewa(t, user, b, 'perubahan', 'Kamu ditandai tidak datang', `Booking ${kode} lewat batas telat ${b.aturan.batasTelatMenit} menit, jadi nggak ada refund.`);
    return { status: 'tidak_datang', cair: 'belum', cekLagi: hapus, riwayat: catat(b, 'Ditandai tidak datang', oleh) };
  });
}

export function laporDatang(kode) {
  return ubahBooking(kode, ({ t, b }) => {
    harus(b, 'tidak_datang');
    if (b.laporanDatang) return null;
    kabari(t, `studios/${b.studioId}`, 'Penyewa bilang dia datang', `${b.nama} · ${kode}`, kode);
    return { laporanDatang: Date.now(), riwayat: catat(b, 'Penyewa melapor datang') };
  });
}

export function batalkanTanda(kode, alasan, oleh) {
  if (!['sudah_main', 'room_dipakai'].includes(alasan)) throw new Gagal(400, 'Alasan harus sudah_main atau room_dipakai.');
  return ubahBooking(kode, ({ t, b, user }) => {
    harus(b, 'tidak_datang');
    const riwayat = catat(b, `Tanda dibatalkan: ${alasan === 'sudah_main' ? 'penyewa sudah main' : 'room sudah dipakai orang'}`, oleh);
    if (alasan === 'sudah_main') {
      kabariPenyewa(t, user, b, 'perubahan', 'Tanda tidak datang dibatalkan', `Studio memastikan kamu datang. Booking ${kode} sekarang tercatat selesai.`);
      return { ...selesaikan(b, oleh), riwayat };
    }
    const jumlah = b.rincian.total;
    kabariPenyewa(t, user, b, 'perubahan', 'Tanda tidak datang dibatalkan', `Isi rekening biar ${rupiah(jumlah)} kembali penuh.`, true);
    return { status: 'dibatalkan', cair: b.cair === 'belum' ? hapus : 'potong', refund: { jumlah, alasan: 'Room sudah dipakai orang', status: 'menunggu_rekening', dimintaPada: Date.now() }, riwayat };
  });
}

// Akun dihapus: booking yang masih berjalan hangus tanpa refund, catatan transaksinya tetap ada tanpa data pribadi.
export const lepasDariAkun = (kode) =>
  ubahBooking(kode, ({ t, b, slot }) => {
    const anonim = { nama: 'Akun dihapus', email: null, noHp: '', catatan: '', ...(b.refund && { 'refund.rekening': hapus }) };
    if (!['belum_bayar', 'aktif'].includes(b.status)) return anonim;
    tulisSlot(t, b, kosongkan(b, slot));
    if (b.status === 'aktif') kabari(t, `studios/${b.studioId}`, 'Booking dibatalkan penyewa', kode, kode);
    return { ...anonim, status: 'dibatalkan', cekLagi: hapus, riwayat: catat(b, 'Akun penyewa dihapus') };
  });

// Menjalankan yang waktunya sudah tiba: slot kedaluwarsa, pengingat, sesi selesai, ajakan mengulas.
export async function sapu(now = Date.now()) {
  const jatuhTempo = await getDb().collection('bookings').where('cekLagi', '<=', now).limit(200).get();
  for (const { id } of jatuhTempo.docs) {
    try {
      await ubahBooking(id, ({ t, b, user, slot }) => {
        if (!(b.cekLagi <= now)) return null;
        if (b.status === 'belum_bayar') {
          tulisSlot(t, b, kosongkan(b, slot));
          kabariPenyewa(t, user, b, 'pembayaran', 'Waktu bayar habis', `Kode QR sudah lewat ${b.aturan.batasBayarMenit} menit, jadi slot kamu dilepas lagi.`, true);
          return { status: 'kedaluwarsa', cekLagi: hapus, riwayat: catat(b, 'Waktu bayar habis') };
        }
        if (b.status === 'aktif' && now < b.selesai) {
          if (now < b.mulai) kabariPenyewa(t, user, b, 'pengingat', 'Sesi kamu sebentar lagi', `Sesi kamu di ${b.studioNama} mulai jam ${jamTeks(b.jam)}.`);
          return { cekLagi: b.selesai };
        }
        // Yang tidak ditandai siapa pun sampai sesi habis dianggap selesai.
        if (['aktif', 'sedang_main'].includes(b.status)) return selesaikan(b, null);
        if (b.status === 'selesai' && !b.diulas) {
          kabariPenyewa(t, user, b, 'ulasan', 'Gimana sesi kamu?', `Kasih ulasan buat sesi kamu di ${b.studioNama}.`);
        }
        return { cekLagi: hapus };
      });
    } catch (err) {
      console.error(`Gagal memproses ${id}:`, err.message);
    }
  }
}
