import { randomInt } from 'node:crypto';
import express from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { auth, getDb } from './firebase.js';
import { email } from './kabar.js';
import { Gagal, MENIT, idDokumen, tanggalWib, teks } from './aturan.js';

const userRef = (uid) => getDb().doc(`users/${uid}`);
const JENIS_NOTIF = ['pengingat', 'pembayaran', 'perubahan', 'ulasan', 'promo'];

export async function token(req) {
  const isi = /^Bearer (.+)$/.exec(req.get('authorization') ?? '')?.[1];
  if (!isi) throw new Gagal(401, 'Masuk dulu, ya.');
  try {
    return await auth().verifyIdToken(isi);
  } catch {
    throw new Gagal(401, 'Sesi kamu habis. Masuk lagi, ya.');
  }
}

const muatUser = (bolehDiblokir) => async (req, _res, next) => {
  const { uid, email_verified: terverifikasi, auth_time: masukPada } = await token(req);
  if (!terverifikasi) throw new Gagal(403, 'Email kamu belum diverifikasi.', { belumVerifikasi: true });
  const user = (await userRef(uid).get()).data();
  if (!user) throw new Gagal(401, 'Akun ini belum punya profil. Masuk lagi, ya.');
  if (user.diblokir && !bolehDiblokir) throw new Gagal(403, 'Akunmu lagi diblokir.', { diblokir: true, alasan: user.diblokir.alasan });
  req.user = { uid, masukPada, ...user };
  next();
};
export const masuk = muatUser(false);
export const masukMeskiDiblokir = muatUser(true); // tetap bisa kirim pesan ke tim Senada

export function baruMasuk(req) {
  if (Date.now() / 1000 - req.user.masukPada > 5 * 60) throw new Gagal(401, 'Masukkan kata sandi kamu lagi.', { perluMasukUlang: true });
}

function cekEmail(nilai) {
  const hasil = teks(nilai, 'Email', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(hasil)) throw new Gagal(400, 'Email belum benar.');
  return hasil;
}

// Kode 6 digit untuk verifikasi, ganti email, dan reset kata sandi. Berlaku 10 menit, 5 kali salah hangus.
async function kirimKode(tujuan, uid, ke) {
  const db = getDb();
  await db.runTransaction(async (t) => {
    const ref = db.doc(`kode/${tujuan}_${uid}`);
    const lama = (await t.get(ref)).data();
    const now = Date.now();
    const hari = tanggalWib(now);
    const ke_n = lama?.hari === hari ? lama.jumlah + 1 : 1;
    if (lama && now - lama.dikirim < 45e3) throw new Gagal(429, 'Tunggu 45 detik sebelum kirim ulang.');
    if (ke_n > 10) throw new Gagal(429, 'Terlalu banyak minta kode. Coba lagi besok.');
    const kode = String(randomInt(1e6)).padStart(6, '0');
    t.set(ref, { kode, ke, dikirim: now, sampai: now + 10 * MENIT, salah: 0, hari, jumlah: ke_n });
    email(t, ke, `${kode} kode Senada Studio kamu`, `Kode kamu ${kode}. Berlaku 10 menit. Jangan kasih kode ini ke siapa pun.`);
  });
}

async function pakaiKode(tujuan, uid, kode) {
  const db = getDb();
  const ke = await db.runTransaction(async (t) => {
    const ref = db.doc(`kode/${tujuan}_${uid}`);
    const k = (await t.get(ref)).data();
    if (!k || k.sampai < Date.now() || k.salah >= 5) return null;
    if (k.kode !== kode) {
      t.update(ref, { salah: k.salah + 1 });
      return null;
    }
    t.update(ref, { sampai: 0 });
    return k.ke;
  });
  if (!ke) throw new Gagal(400, 'Kodenya nggak cocok. Cek lagi email kamu, ya.');
  return ke;
}

export const akun = express.Router();

// Dipanggil setelah daftar atau masuk lewat Firebase Auth (email maupun Google). Membuat profil kalau belum ada.
akun.post('/masuk', async (req, res) => {
  const { uid } = await token(req);
  const u = await auth().getUser(uid).catch(() => {
    throw new Gagal(401, 'Akun ini sudah nggak ada.');
  });
  if (!u.email) throw new Gagal(400, 'Akun ini belum punya email.');
  const nama = teks(req.body?.nama, 'Nama', 100, false) || u.displayName || u.email.split('@')[0];
  try {
    await userRef(uid).create({
      nama, email: u.email, noHp: '', foto: u.photoURL ?? null, favorit: [], dilihat: [], notif: {}, setujuVersi: null, dibuat: Date.now(),
    });
  } catch (err) {
    if (err.code !== 6) throw err; // 6: profil sudah ada
  }
  const profil = (await userRef(uid).get()).data();
  if (profil.diblokir) throw new Gagal(403, 'Akunmu lagi diblokir.', { diblokir: true, alasan: profil.diblokir.alasan });
  if (!u.emailVerified) await kirimKode('verifikasi', uid, u.email).catch((err) => { if (err.status !== 429) throw err; });
  res.json({ uid, ...profil, terverifikasi: u.emailVerified });
});

akun.post('/verifikasi/kirim', async (req, res) => {
  const u = await token(req);
  if (!u.email_verified) await kirimKode('verifikasi', u.uid, u.email);
  res.json({ ok: true });
});

akun.post('/verifikasi', async (req, res) => {
  const { uid, email: emailToken } = await token(req);
  if ((await pakaiKode('verifikasi', uid, req.body?.kode)) !== emailToken) throw new Gagal(400, 'Kode ini buat email yang lain.');
  await auth().updateUser(uid, { emailVerified: true });
  res.json({ ok: true }); // aplikasi perlu getIdToken(true) setelah ini
});

// Jawabannya selalu sama, supaya orang lain nggak bisa menebak email mana yang terdaftar.
akun.post('/lupa-sandi', async (req, res) => {
  const ke = cekEmail(req.body?.email);
  try {
    await kirimKode('sandi', (await auth().getUserByEmail(ke)).uid, ke);
  } catch (err) {
    if (err.code !== 'auth/user-not-found' && err.status !== 429) throw err;
  }
  res.json({ ok: true });
});

akun.post('/sandi-baru', async (req, res) => {
  const ke = cekEmail(req.body?.email);
  const sandi = req.body?.sandi;
  if (typeof sandi !== 'string' || sandi.length < 8 || sandi.length > 128) throw new Gagal(400, 'Kata sandi minimal 8 karakter.');
  const u = await auth().getUserByEmail(ke).catch((err) => {
    if (err.code !== 'auth/user-not-found') throw err;
    throw new Gagal(400, 'Kodenya nggak cocok. Cek lagi email kamu, ya.');
  });
  await pakaiKode('sandi', u.uid, req.body?.kode);
  await auth().updateUser(u.uid, { password: sandi, emailVerified: true });
  await auth().revokeRefreshTokens(u.uid);
  res.json({ ok: true });
});

akun.get('/', masuk, (req, res) => res.json(req.user));

akun.patch('/', masuk, async (req, res) => {
  const { nama, noHp, foto, notif, setujuVersi } = req.body ?? {};
  const ubah = {};
  if (nama !== undefined) ubah.nama = teks(nama, 'Nama lengkap', 100);
  if (noHp !== undefined) {
    ubah.noHp = teks(noHp, 'Nomor HP', 20).replace(/[\s-]/g, '');
    if (!/^(\+62|0)8\d{7,12}$/.test(ubah.noHp)) throw new Gagal(400, 'Nomor HP belum benar.');
  }
  if (foto !== undefined) ubah.foto = foto === null ? null : cekFoto(foto);
  if (setujuVersi !== undefined) ubah.setujuVersi = teks(setujuVersi, 'Versi', 20);
  for (const [jenis, nyala] of Object.entries(notif ?? {})) {
    if (!JENIS_NOTIF.includes(jenis) || typeof nyala !== 'boolean') throw new Gagal(400, 'Pengaturan notifikasi nggak dikenal.');
    ubah[`notif.${jenis}`] = nyala;
  }
  if (Object.keys(ubah).length === 0) throw new Gagal(400, 'Nggak ada yang diubah.');
  await userRef(req.user.uid).update(ubah);
  res.json((await userRef(req.user.uid).get()).data());
});

// Foto diunggah aplikasi ke Firebase Storage, backend cuma menyimpan tautannya.
export function cekFoto(nilai) {
  const url = teks(nilai, 'Foto', 1000);
  if (!/^https:\/\/(firebasestorage\.googleapis\.com|storage\.googleapis\.com|[\w-]+\.googleusercontent\.com)\//.test(url)) {
    throw new Gagal(400, 'Foto harus dari Firebase Storage.');
  }
  return url;
}

akun.post('/email', masuk, async (req, res) => {
  baruMasuk(req);
  const ke = cekEmail(req.body?.email);
  const dipakai = await auth().getUserByEmail(ke).then(() => true, (err) => {
    if (err.code !== 'auth/user-not-found') throw err;
    return false;
  });
  if (dipakai) throw new Gagal(409, 'Email ini sudah terdaftar.');
  await kirimKode('email', req.user.uid, ke);
  res.json({ ok: true });
});

akun.post('/email/verifikasi', masuk, async (req, res) => {
  const ke = await pakaiKode('email', req.user.uid, req.body?.kode);
  await auth().updateUser(req.user.uid, { email: ke, emailVerified: true });
  await userRef(req.user.uid).update({ email: ke });
  res.json({ email: ke });
});

akun.put('/favorit/:studioId', masuk, async (req, res) => {
  const id = idDokumen(req.params.studioId, 'Studio');
  if (!(await getDb().doc(`studios/${id}`).get()).exists) throw new Gagal(404, 'Studio nggak ketemu.');
  await userRef(req.user.uid).update({ favorit: FieldValue.arrayUnion(id) });
  res.json({ ok: true });
});

akun.delete('/favorit/:studioId', masuk, async (req, res) => {
  await userRef(req.user.uid).update({ favorit: FieldValue.arrayRemove(req.params.studioId) });
  res.json({ ok: true });
});

akun.put('/dilihat/:studioId', masuk, async (req, res) => {
  const studioId = idDokumen(req.params.studioId, 'Studio');
  const dilihat = [{ studioId, pada: Date.now() }, ...req.user.dilihat.filter((d) => d.studioId !== studioId)].slice(0, 20);
  await userRef(req.user.uid).update({ dilihat });
  res.json({ ok: true });
});

export async function daftarNotifikasi(pemilik) {
  const snap = await getDb().collection(`${pemilik}/notifikasi`).orderBy('pada', 'desc').limit(50).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

akun.get('/notifikasi', masuk, async (req, res) => res.json(await daftarNotifikasi(`users/${req.user.uid}`)));

akun.post('/notifikasi/dibaca', masuk, async (req, res) => {
  const belum = await getDb().collection(`users/${req.user.uid}/notifikasi`).where('dibaca', '==', false).limit(400).get();
  const batch = getDb().batch();
  belum.docs.forEach((d) => batch.update(d.ref, { dibaca: true }));
  await batch.commit();
  res.json({ ok: true });
});
