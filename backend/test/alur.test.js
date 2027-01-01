// Jalankan dengan `npm test`. Memakai emulator lokal, tidak pernah menyentuh Firestore asli.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { after, before, test } from 'node:test';
import { getDb } from '../firebase.js';
import { sapu } from '../booking.js';
import { MENIT, seninDari, tambahHari, tambahHariKerja, tanggalWib } from '../aturan.js';

assert.ok(process.env.FIRESTORE_EMULATOR_HOST, 'Jalankan lewat npm test');
const db = getDb();
const KUNCI = 'kunci-uji';
const server = [];
const besok = tambahHari(tanggalWib(), 1);
const lusa = tambahHari(tanggalWib(), 2);
const REK = { bank: 'BCA', nomor: '1234567890', nama: 'raka  pratama' };

async function nyalakan(port, env) {
  const p = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: port, ...env }, stdio: ['ignore', 'pipe', 'inherit'] });
  server.push(p);
  await new Promise((ok, gagal) => { p.stdout.once('data', ok); p.once('exit', gagal); });
}

const panggil = async (metode, path, token, body, port = 3998) => {
  const res = await fetch(`http://localhost:${port}/api${path}`, {
    method: metode, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body),
  });
  return { status: res.status, ...(await res.json().then((d) => ({ data: d }))) };
};
const ok = async (...a) => {
  const r = await panggil(...a);
  assert.ok(r.status < 300, `${a[0]} ${a[1]} → ${r.status} ${JSON.stringify(r.data)}`);
  return r.data;
};
const tolak = async (status, ...a) => {
  const r = await panggil(...a);
  assert.equal(r.status, status, `${a[0]} ${a[1]} → ${JSON.stringify(r.data)}`);
  return r.data;
};

const authApi = async (aksi, body) => {
  const res = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:${aksi}?key=x`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true, ...body }),
  });
  return res.json();
};
const login = async (email, password = 'rahasia123') => (await authApi('signInWithPassword', { email, password })).idToken;
const kodeEmail = async (tujuan, uid) => (await db.doc(`kode/${tujuan}_${uid}`).get()).data().kode;

async function orang(nama, email) {
  const { idToken, localId: uid } = await authApi('signUp', { email, password: 'rahasia123' });
  await ok('POST', '/akun/masuk', idToken, { nama });
  await ok('POST', '/akun/verifikasi', idToken, { kode: await kodeEmail('verifikasi', uid) });
  return { uid, email, token: await login(email) };
}
const pesan = (o, isi) => ok('POST', '/bookings', o.token, { studioId: 'akustika', roomId: 'room-1', tanggal: besok, jam: 14, ...isi });
const lunas = async (o, isi) => {
  const b = await pesan(o, isi);
  return ok('POST', `/bookings/${b.kode}/simulasi-bayar`, o.token);
};
const data = async (kode) => (await db.doc(`bookings/${kode}`).get()).data();
const slot = async (tanggal, room = 'room-1') => (await db.doc(`slots/akustika_${room}_${tanggal}`).get()).data()?.jam ?? {};
// Menggeser sesi supaya mulai sekian menit dari sekarang.
const geser = (kode, menit) => {
  const mulai = Date.now() + menit * MENIT;
  return db.doc(`bookings/${kode}`).update({ mulai, selesai: mulai + 120 * MENIT, tanggal: tanggalWib() });
};

let raka, nadia, admin, uang, bagas, rani;
before(async () => {
  execFileSync(process.execPath, ['seed.js'], { env: process.env });
  await nyalakan(3998, { SIMULASI_BAYAR: '1', MIDTRANS_SERVER_KEY: '' });
  await nyalakan(3999, { MIDTRANS_SERVER_KEY: KUNCI });
  [raka, nadia, admin, uang, bagas, rani] = await Promise.all([
    orang('Raka Pratama', 'raka@email.example'), orang('Nadia Putri', 'nadia@email.example'), orang('Ayu Lestari', 'ayu@senada.example'),
    orang('Reza Maulana', 'reza@senada.example'), orang('Bagas Wirawan', 'bagas@email.example'), orang('Rani Puspita', 'rani@email.example'),
  ]);
  execFileSync(process.execPath, ['seed.js', admin.email], { env: process.env });
  await db.doc(`staf/${bagas.uid}`).set({ panel: 'studio', peran: 'pemilik', email: bagas.email, studioIds: ['akustika'] });
  await ok('PUT', '/panel/tim/anggota', admin.token, { email: uang.email, peran: 'keuangan' });
  await ok('PUT', '/panel/studio/akustika/staf', bagas.token, { email: rani.email, peran: 'resepsionis' });
});
after(() => server.forEach((p) => p.kill()));

test('daftar, verifikasi, dan reset kata sandi', async () => {
  const { idToken, localId: uid } = await authApi('signUp', { email: 'baru@email.example', password: 'rahasia123' });
  await ok('POST', '/akun/masuk', idToken, { nama: 'Orang Baru' });
  assert.equal((await tolak(403, 'GET', '/bookings', idToken)).belumVerifikasi, true);
  await tolak(400, 'POST', '/akun/verifikasi', idToken, { kode: 'salah' });
  await tolak(429, 'POST', '/akun/verifikasi/kirim', idToken);
  await ok('POST', '/akun/verifikasi', idToken, { kode: await kodeEmail('verifikasi', uid) });
  await ok('GET', '/bookings', await login('baru@email.example'));

  await ok('POST', '/akun/lupa-sandi', null, { email: 'baru@email.example' });
  await ok('POST', '/akun/lupa-sandi', null, { email: 'nggakada@email.example' });
  const kode = await kodeEmail('sandi', uid);
  const reset = (k) => ({ email: 'baru@email.example', kode: k, sandi: 'sandibaru123' });
  for (let i = 0; i < 5; i++) await tolak(400, 'POST', '/akun/sandi-baru', null, reset('x'));
  await tolak(400, 'POST', '/akun/sandi-baru', null, reset(kode)); // hangus setelah 5 kali salah
  await db.doc(`kode/sandi_${uid}`).update({ salah: 0 });
  await ok('POST', '/akun/sandi-baru', null, reset(kode));
  await tolak(400, 'POST', '/akun/sandi-baru', null, reset(kode)); // sekali pakai
  assert.ok(await login('baru@email.example', 'sandibaru123'));
  assert.equal(await login('baru@email.example'), undefined);
});

test('cari studio tanpa login', async () => {
  const barat = await ok('GET', `/studios?kota=Jakarta%20Barat&urut=termurah&tanggal=${besok}`);
  assert.equal(barat[0].nama, 'Melodi Hub');
  assert.ok(!barat.some((s) => s.id === 'nada-kita'));
  assert.equal((await ok('GET', '/studios?id=nada-kita'))[0].aktif, false);
  assert.equal((await ok('GET', '/studios?lat=-6.1749&lng=106.7886'))[0].id, 'melodi');
  assert.equal('whatsapp' in (await ok('GET', '/studios/akustika')), false);
  assert.equal('komisi' in (await ok('GET', '/konten/aturan')), false);
  await tolak(400, 'GET', '/studios?hargaMin=murah');
});

test('slot rebutan cuma jatuh ke satu orang', async () => {
  const isi = { studioId: 'gema', roomId: 'room-1', tanggal: besok };
  const hasil = await Promise.all([raka, nadia, bagas, rani].map((o, i) => panggil('POST', '/bookings', o.token, { ...isi, jam: 14 + (i % 2) })));
  assert.deepEqual(hasil.map((r) => r.status).sort(), [201, 409, 409, 409]);
  const i = hasil.findIndex((r) => r.status === 201);
  const o = [raka, nadia, bagas, rani][i];
  await tolak(409, 'POST', '/bookings', o.token, { ...isi, jam: 18 }); // yang belum dibayar harus diselesaikan dulu
  assert.equal((await ok('POST', `/bookings/${hasil[i].data.kode}/batal`, o.token)).status, 'dibatalkan');
  assert.deepEqual((await db.doc(`slots/gema_room-1_${besok}`).get()).data().jam, {});
});

test('jadwal yang nggak boleh dipesan', async () => {
  const isi = { studioId: 'akustika', roomId: 'room-1', tanggal: besok, jam: 14 };
  for (const [status, beda] of [
    [400, { jam: 21 }], [400, { jam: 9 }], [400, { tanggal: tambahHari(tanggalWib(), 8) }], [400, { tanggal: tambahHari(tanggalWib(), -1) }],
    [400, { tanggal: '2026-02-30' }], [400, { studioId: 'a/b' }], [404, { roomId: 'room-9' }], [409, { studioId: 'nada-kita' }], [400, { catatan: 'x'.repeat(201) }],
  ]) await tolak(status, 'POST', '/bookings', raka.token, { ...isi, ...beda });
});

test('bayar, ubah jadwal, batal, dan refund', async () => {
  const b = await lunas(raka, { jam: 14, catatan: 'Bawa 2 gitar' });
  assert.equal(b.status, 'aktif');
  const { sewa, biayaLayanan, biayaAplikasi, ppn, total } = b.rincian;
  assert.deepEqual([sewa, biayaLayanan, biayaAplikasi, ppn, total], [300000, 5000, 2000, 33000, 340000]);
  await tolak(404, 'GET', `/bookings/${b.kode}`, nadia.token);

  const pindah = await ok('POST', `/bookings/${b.kode}/jadwal`, raka.token, { tanggal: besok, jam: 15 }); // tumpang tindih dengan jam lamanya sendiri
  assert.deepEqual(Object.keys(await slot(besok)), ['15', '16']);
  assert.notEqual(pindah.qrCheckin, b.qrCheckin);
  assert.equal((await ok('POST', '/panel/studio/akustika/checkin', rani.token, { qr: b.qrCheckin })).masalah.sebab, 'tiket_lama');
  assert.equal((await ok('POST', '/panel/studio/akustika/checkin', rani.token, { qr: pindah.qrCheckin })).masalah.sebab, 'salah_hari');
  await ok('POST', `/bookings/${b.kode}/jadwal`, raka.token, { tanggal: lusa, jam: 10 });
  assert.deepEqual(await slot(besok), {});
  assert.deepEqual(Object.keys(await slot(lusa)), ['10', '11']);

  await tolak(400, 'POST', `/bookings/${b.kode}/batal`, raka.token, { alasan: 'Jadwal berubah' }); // rekening wajib
  const batal = await ok('POST', `/bookings/${b.kode}/batal`, raka.token, { alasan: 'Jadwal berubah', rekening: { ...REK, nama: 'Raka P' } });
  assert.deepEqual([batal.status, batal.refund.jumlah, batal.refund.status], ['dibatalkan', 333000, 'ditahan']);
  assert.deepEqual(await slot(lusa), {});
  await tolak(409, 'POST', `/panel/tim/bookings/${b.kode}/refund`, uang.token, { aksi: 'kirim' });
  assert.equal((await ok('POST', `/bookings/${b.kode}/rekening`, raka.token, REK)).refund.status, 'menunggu');
  assert.ok((await ok('GET', '/panel/tim/refund', uang.token)).some((r) => r.kode === b.kode));
  await ok('POST', `/panel/tim/bookings/${b.kode}/refund`, uang.token, { aksi: 'kirim' });
  await tolak(409, 'POST', `/panel/tim/bookings/${b.kode}/refund`, uang.token, { aksi: 'kirim' }); // nggak bisa terkirim dua kali
  assert.equal((await ok('GET', `/bookings/${b.kode}`, raka.token)).refund.status, 'terkirim');
});

test('hari-H nggak bisa diubah atau dibatalkan penyewa, tapi studio bisa', async () => {
  const b = await lunas(raka, { jam: 10 });
  await geser(b.kode, 60);
  await tolak(409, 'POST', `/bookings/${b.kode}/batal`, raka.token, { alasan: 'x', rekening: REK });
  await tolak(409, 'POST', `/bookings/${b.kode}/jadwal`, raka.token, { tanggal: lusa, jam: 10 });
  assert.equal((await ok('POST', `/panel/studio/akustika/bookings/${b.kode}/batal`, rani.token, { alasan: 'Alat atau listrik bermasalah' })).diterima, 0);
  const { refund } = await data(b.kode);
  assert.deepEqual([refund.jumlah, refund.status], [340000, 'menunggu_rekening']);
});

test('waktu bayar habis dan pembayaran telat', async () => {
  const b = await pesan(raka, { jam: 18 });
  await db.doc(`bookings/${b.kode}`).update({ batasBayar: Date.now() - 1000, cekLagi: Date.now() - 1000 });
  await db.doc(`slots/akustika_room-1_${besok}`).update({ 'jam.18.sampai': Date.now() - 1000, 'jam.19.sampai': Date.now() - 1000 });
  const punyaNadia = await lunas(nadia, { jam: 18 }); // langsung kosong tanpa menunggu sapu
  await sapu();
  assert.equal((await data(b.kode)).status, 'kedaluwarsa');
  assert.equal((await slot(besok))[18].kode, punyaNadia.kode); // slot orang lain nggak ikut terlepas

  await ok('POST', `/bookings/${b.kode}/simulasi-bayar`, raka.token);
  assert.equal((await data(b.kode)).bayarTelat.status, 'dicek');
  await tolak(409, 'POST', `/panel/tim/bookings/${b.kode}/cocokkan`, uang.token, { keputusan: 'aktifkan' });
  await ok('POST', `/panel/tim/bookings/${b.kode}/cocokkan`, uang.token, { keputusan: 'kembalikan' });
  const d = await data(b.kode);
  assert.deepEqual([d.status, d.refund.jumlah, d.refund.status], ['dibatalkan', 340000, 'menunggu_rekening']);
  assert.equal((await ok('POST', `/bookings/${b.kode}/rekening`, raka.token, REK)).refund.status, 'menunggu');

  const c = await pesan(raka, { jam: 20 });
  await db.doc(`bookings/${c.kode}`).update({ batasBayar: Date.now() - 1000, cekLagi: Date.now() - 1000 });
  await sapu();
  await ok('POST', `/bookings/${c.kode}/simulasi-bayar`, raka.token);
  await ok('POST', `/panel/tim/bookings/${c.kode}/cocokkan`, uang.token, { keputusan: 'aktifkan' });
  assert.equal((await data(c.kode)).status, 'aktif');
  assert.equal((await slot(besok))[20].kode, c.kode);
});

test('check-in, tidak datang, dan batalkan tanda', async () => {
  const main = await lunas(raka, { roomId: 'room-2', jam: 10 });
  await geser(main.kode, 60);
  assert.equal((await ok('POST', '/panel/studio/akustika/checkin', rani.token, { qr: main.kode })).masalah.sebab, 'terlalu_awal');
  await geser(main.kode, -5);
  await tolak(409, 'POST', `/panel/studio/akustika/bookings/${main.kode}/tidak-datang`, rani.token);
  await ok('POST', '/panel/studio/akustika/checkin', rani.token, { qr: main.qrCheckin, mulai: true });
  assert.equal((await tolak(409, 'POST', '/panel/studio/akustika/checkin', rani.token, { qr: main.kode, mulai: true })).sebab, 'sedang_main');
  await ok('POST', `/panel/studio/akustika/bookings/${main.kode}/selesai`, rani.token);

  const telat = await lunas(raka, { roomId: 'room-2', jam: 12 });
  await geser(telat.kode, -20);
  assert.equal((await tolak(409, 'POST', '/panel/studio/akustika/checkin', rani.token, { qr: telat.kode, mulai: true })).bisaDipaksa, true);
  await ok('POST', `/panel/studio/akustika/bookings/${telat.kode}/tidak-datang`, rani.token);
  await ok('POST', `/bookings/${telat.kode}/lapor-datang`, raka.token);
  await tolak(403, 'POST', `/panel/studio/akustika/bookings/${telat.kode}/batal-tanda`, rani.token, { alasan: 'sudah_main' });
  assert.equal((await ok('POST', `/panel/studio/akustika/bookings/${telat.kode}/batal-tanda`, bagas.token, { alasan: 'sudah_main' })).status, 'selesai');

  const dipakai = await lunas(raka, { roomId: 'room-2', jam: 14 });
  await geser(dipakai.kode, -20);
  await ok('POST', `/panel/studio/akustika/bookings/${dipakai.kode}/tidak-datang`, rani.token);
  await ok('POST', `/panel/studio/akustika/bookings/${dipakai.kode}/batal-tanda`, bagas.token, { alasan: 'room_dipakai' });
  assert.equal((await data(dipakai.kode)).refund.jumlah, 340000);

  const lupa = await lunas(raka, { roomId: 'room-2', jam: 16 });
  await geser(lupa.kode, -121);
  await db.doc(`bookings/${lupa.kode}`).update({ cekLagi: Date.now() - 1 });
  await sapu();
  assert.equal((await data(lupa.kode)).status, 'selesai');
});

test('ulasan, balasan, laporan, dan rating', async () => {
  const b = await lunas(nadia, { roomId: 'room-3', jam: 10 });
  await tolak(409, 'POST', `/bookings/${b.kode}/ulasan`, nadia.token, { bintang: 5 });
  await geser(b.kode, -5);
  await ok('POST', '/panel/studio/akustika/checkin', rani.token, { qr: b.kode, mulai: true });
  await ok('POST', `/panel/studio/akustika/bookings/${b.kode}/selesai`, rani.token);
  await tolak(400, 'POST', `/bookings/${b.kode}/ulasan`, nadia.token, { bintang: 6 });
  await ok('POST', `/bookings/${b.kode}/ulasan`, nadia.token, { bintang: 4, teks: 'Oke' });
  await tolak(409, 'POST', `/bookings/${b.kode}/ulasan`, nadia.token, { bintang: 4 });
  const rating = async () => (await ok('GET', '/studios/akustika')).rating;
  assert.deepEqual([(await rating()).rata, (await rating()).jumlah], [4, 1]);
  await ok('POST', `/panel/studio/akustika/ulasan/${b.kode}/balas`, bagas.token, { teks: 'Makasih!' });
  await ok('POST', `/ulasan/${b.kode}/lapor`, raka.token, { alasan: 'Kata kasar' });
  assert.equal((await ok('GET', '/panel/tim/ulasan?dilaporkan=1', admin.token)).length, 1);
  await tolak(403, 'POST', `/panel/tim/ulasan/${b.kode}/tampil`, uang.token, { alasan: 'Kata kasar' });
  for (let i = 0; i < 2; i++) await ok('POST', `/panel/tim/ulasan/${b.kode}/tampil`, admin.token, { alasan: 'Kata kasar' });
  assert.equal((await rating()).jumlah, 0);
  assert.equal((await ok('GET', '/studios/akustika/ulasan')).length, 0);
  await ok('POST', `/panel/tim/ulasan/${b.kode}/tampil`, admin.token, { tampil: true });
  const [u] = await ok('GET', '/studios/akustika/ulasan');
  assert.deepEqual([u.balasan.teks, 'uid' in u, (await rating()).jumlah], ['Makasih!', false, 1]);
});

test('hak akses panel', async () => {
  await tolak(403, 'GET', '/panel/saya', raka.token);
  await tolak(403, 'GET', '/panel/studio/gema/bookings', bagas.token);
  await tolak(403, 'GET', '/panel/tim/bookings', bagas.token);
  await tolak(403, 'GET', '/panel/tim/pengguna', uang.token);
  await tolak(403, 'PUT', '/panel/tim/aturan', uang.token, {});
  await tolak(403, 'GET', '/panel/studio/akustika/staf', rani.token);
  const semua = await ok('GET', `/panel/studio/akustika/bookings?tanggal=${besok}`, rani.token);
  assert.ok(semua.length && semua.every((b) => !('email' in b) && !('refund' in b) && !('tiket' in b)));
  assert.ok((await ok('GET', '/panel/tim/log', admin.token)).length);
  const aturan = await ok('GET', '/panel/tim/aturan', admin.token);
  await tolak(400, 'PUT', '/panel/tim/aturan', admin.token, { ...aturan, ppn: 1000 });
  await ok('PUT', '/panel/tim/aturan', admin.token, aturan);
});

test('blokir jam, kelola room, dan alat', async () => {
  const blokir = { roomId: 'room-3', tanggal: lusa, dari: 16, sampai: 18, alasan: 'Servis AC' };
  await ok('POST', '/panel/studio/akustika/blokir', rani.token, blokir);
  await tolak(409, 'POST', '/bookings', nadia.token, { studioId: 'akustika', roomId: 'room-3', tanggal: lusa, jam: 15 });
  assert.equal((await ok('GET', `/panel/studio/akustika/jadwal?tanggal=${lusa}`, rani.token)).ditutup.length, 2);
  await ok('POST', '/panel/studio/akustika/buka-blokir', rani.token, blokir);
  const b = await lunas(nadia, { roomId: 'room-3', tanggal: lusa, jam: 16 });
  await tolak(409, 'POST', '/panel/studio/akustika/blokir', rani.token, blokir);
  await tolak(409, 'DELETE', '/panel/studio/akustika/rooms/room-3', bagas.token);
  const rooms = await ok('PUT', '/panel/studio/akustika/rooms/baru', bagas.token, { nama: 'Room 4', tipe: 'Regular', kapasitas: 4, ukuran: '4 × 4 m', harga: 90000 });
  const { id } = rooms.at(-1);
  await ok('PUT', `/panel/studio/akustika/rooms/${id}/alat`, bagas.token, [{ nama: 'Cajon', merek: 'Meinl', jumlah: 1, kategori: 'Instrumen', kondisi: 'rusak' }]);
  assert.deepEqual((await ok('GET', '/studios/akustika')).rooms.find((r) => r.id === id).alat, []); // alat rusak disembunyikan
  assert.equal((await ok('DELETE', `/panel/studio/akustika/rooms/${id}`, bagas.token)).length, 3);
  assert.equal((await ok('POST', `/panel/tim/bookings/${b.kode}/batal`, admin.token, { alasan: 'Diminta penyewa' })).refund.jumlah, 499500);
});

test('webhook Midtrans', async () => {
  const b = await pesan(nadia, { tanggal: lusa, jam: 20 });
  const isi = { order_id: `${b.kode}-1`, status_code: '200', gross_amount: '340000.00', transaction_status: 'settlement', transaction_id: 'tx-1', settlement_time: new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 19).replace('T', ' ') };
  const tanda = createHash('sha512').update(isi.order_id + isi.status_code + isi.gross_amount + KUNCI).digest('hex');
  await tolak(403, 'POST', '/webhook/midtrans', null, { ...isi, signature_key: tanda.replace(/^./, (c) => (c === '0' ? '1' : '0')) }, 3999);
  assert.equal((await data(b.kode)).status, 'belum_bayar');
  for (let i = 0; i < 2; i++) await ok('POST', '/webhook/midtrans', null, { ...isi, signature_key: tanda }, 3999);
  const d = await data(b.kode);
  assert.deepEqual([d.status, d.idTransaksi, d.riwayat.length, d.bayarGanda], ['aktif', 'tx-1', 2, undefined]);
  await tolak(404, 'POST', `/bookings/${b.kode}/simulasi-bayar`, nadia.token, {}, 3999); // tombol pura-pura mati kalau Midtrans dipakai
});

test('blokir pengguna, bantuan, dan hapus akun', async () => {
  const o = await orang('Lukman Hakim', 'lukman@email.example');
  await ok('POST', `/panel/tim/pengguna/${o.uid}/blokir`, admin.token, { alasan: 'Promosi atau spam' });
  assert.equal((await tolak(403, 'GET', '/bookings', o.token)).alasan, 'Promosi atau spam');
  const { id } = await ok('POST', '/bantuan', o.token, { topik: 'Akun', pesan: 'Kok diblokir?' });
  await ok('POST', `/panel/tim/bantuan/${id}`, admin.token, { pesan: 'Sudah kami buka.' });
  await ok('POST', `/panel/tim/pengguna/${o.uid}/blokir`, admin.token, { blokir: false });
  assert.equal((await ok('GET', '/bantuan', o.token))[0].pesan.length, 2);
  assert.equal((await ok('GET', '/akun/notifikasi', o.token))[0].judul, 'Tim Senada membalas');

  const b = await lunas(o, { roomId: 'room-2', tanggal: lusa, jam: 10 });
  await ok('DELETE', '/akun', o.token, { alasan: 'Jarang dipakai' });
  const d = await data(b.kode);
  assert.deepEqual([d.status, d.nama, d.email, d.refund], ['dibatalkan', 'Akun dihapus', null, undefined]);
  assert.deepEqual(await slot(lusa, 'room-2'), {});
  await tolak(401, 'GET', '/bookings', o.token);
  await tolak(401, 'POST', '/akun/masuk', o.token);
  await tolak(409, 'DELETE', '/akun', raka.token); // masih ada refund yang jalan
});

test('pencairan mingguan, rekening, dan Pendapatan', async () => {
  const S = '/panel/studio/akustika';
  const T = '/panel/tim';
  const mingguLalu = tambahHari(seninDari(tanggalWib()), -1);
  // Sesi yang selesai atau tidak datang minggu lalu.
  const sesiLalu = async (roomId, jam, tidakDatang) => {
    const b = await lunas(raka, { roomId, tanggal: tambahHari(tanggalWib(), 3), jam });
    await geser(b.kode, -20);
    if (tidakDatang) await ok('POST', `${S}/bookings/${b.kode}/tidak-datang`, rani.token);
    else {
      await ok('POST', `${S}/checkin`, rani.token, { qr: b.kode, mulai: true, paksa: true });
      await ok('POST', `${S}/bookings/${b.kode}/selesai`, rani.token);
    }
    await db.doc(`bookings/${b.kode}`).update({ tanggal: mingguLalu, bulan: mingguLalu.slice(0, 7) });
    return b.kode;
  };
  const deluxe = await sesiLalu('room-1', 10);
  const vip = await sesiLalu('room-3', 10, true);
  const baris = async () => (await ok('GET', `${T}/pencairan`, uang.token)).studio.find((r) => r.studioId === 'akustika');
  const setujui = async (dibayar) => (await ok('POST', `${T}/pencairan`, uang.token, { studio: [{ studioId: 'akustika', dibayar }] }))[0];

  let r = await baris();
  assert.deepEqual([r.sesi, r.sewa, r.komisi, r.dibayar, r.status], [2, 750000, 75000, 675000, 'belum_ada_rekening']);
  assert.ok((await setujui(675000)).error);

  const rek = { bank: 'Mandiri', nomor: '1230009875540', nama: 'Akustika Music Group' };
  await tolak(403, 'PUT', `${S}/rekening`, rani.token, rek);
  await ok('PUT', `${S}/rekening`, bagas.token, rek);
  await tolak(403, 'GET', `${S}/pendapatan`, rani.token);
  assert.equal(JSON.stringify(await ok('GET', '/studios/akustika')).includes(rek.nomor), false);
  await tolak(409, 'POST', `${T}/rekening/akustika`, uang.token, { cocok: true, nomor: '99999999' });
  await ok('POST', `${T}/rekening/akustika`, uang.token, { cocok: true, nomor: rek.nomor });
  await tolak(403, 'GET', `${T}/pencairan`, bagas.token);

  assert.ok((await setujui(700000)).error); // jumlah di layar harus sama dengan hitungan terbaru
  const dobel = await Promise.all([setujui(675000), setujui(675000)]);
  assert.equal(dobel.filter((h) => h.id).length, 1); // nggak pernah terbayar dua kali
  const { id } = dobel.find((h) => h.id);
  assert.equal(await baris(), undefined);

  const bulan = mingguLalu.slice(0, 7);
  let p = await ok('GET', `${S}/pendapatan?bulan=${bulan}`, bagas.token);
  const m = p.minggu.find((x) => x.sampai === mingguLalu);
  assert.deepEqual([m.sewa, m.diterima, m.status, m.perRoom['Room 3'], p.rekening.akhir], [750000, 675000, 'terkirim', 1, '540']);

  await ok('POST', `${T}/pencairan/${id}`, uang.token, { aksi: 'gagal', alasan: 'Rekening tidak aktif' });
  p = await ok('GET', `${S}/pendapatan?bulan=${bulan}`, bagas.token);
  assert.equal(p.minggu.find((x) => x.sampai === mingguLalu).status, 'gagal');
  await ok('PUT', `${S}/rekening`, bagas.token, { ...rek, nomor: '1230009875541' });
  await tolak(409, 'POST', `${T}/pencairan/${id}`, uang.token, { aksi: 'kirim_ulang' }); // rekening baru belum diperiksa
  await ok('POST', `${T}/rekening/akustika`, uang.token, { cocok: true, nomor: '1230009875541' });
  assert.equal((await ok('POST', `${T}/pencairan/${id}`, uang.token, { aksi: 'kirim_ulang' })).rekening.nomor, '1230009875541');

  // Tanda dibatalkan setelah dicairkan: yang sudah main nggak dibayar lagi, yang di-refund dipotong dari pencairan berikutnya.
  await ok('POST', `${S}/bookings/${vip}/batal-tanda`, bagas.token, { alasan: 'room_dipakai' });
  assert.equal((await data(vip)).refund.jumlah, 506500);
  r = await baris();
  assert.deepEqual([r.dibayar, r.status], [-405000, 'nihil']);
  assert.ok((await setujui(-405000)).error);
  await sesiLalu('room-3', 12);
  const lain = await sesiLalu('room-1', 12, true);
  r = await baris();
  assert.deepEqual([r.sewa, r.potongan, r.dibayar], [750000, 405000, 270000]);
  assert.ok((await setujui(270000)).id);
  await ok('POST', `${S}/bookings/${lain}/batal-tanda`, bagas.token, { alasan: 'sudah_main' });
  assert.equal(await baris(), undefined);
  assert.notEqual((await data(deluxe)).cair, 'belum');
  assert.equal((await ok('GET', `${T}/pencairan/riwayat`, uang.token)).length, 2);
});

test('hari kerja melewati akhir pekan', () => {
  assert.equal(tambahHariKerja('2026-12-24', 2), '2026-12-28');
  assert.deepEqual(['2026-12-21', '2026-12-27', '2027-01-01'].map(seninDari), ['2026-12-21', '2026-12-21', '2026-12-28']);
});
