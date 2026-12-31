import { getDb } from './firebase.js';

// Email dikirim ekstensi Firebase "Trigger Email" yang memantau koleksi `mail`.
export function email(t, to, subject, text) {
  if (to) t.create(getDb().collection('mail').doc(), { to, message: { subject, text } });
}

// pemilik: `users/{uid}`, `studios/{id}`, atau `tim/senada`. t: transaksi atau batch.
export function kabari(t, pemilik, judul, isi, kode = null) {
  t.create(getDb().collection(`${pemilik}/notifikasi`).doc(), { judul, isi, kode, dibaca: false, pada: Date.now() });
}

// Notifikasi penyewa yang bisa dimatikan dari Profil. Email pembayaran dan refund tetap terkirim.
export function kabariPenyewa(t, user, b, jenis, judul, isi, lewatEmail = false) {
  if (!user) return; // akunnya sudah dihapus
  if (user.notif?.[jenis] !== false) kabari(t, `users/${b.uid}`, judul, isi, b.kode);
  if (lewatEmail) email(t, user.email, judul, isi);
}
