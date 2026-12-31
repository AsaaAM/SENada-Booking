// Hitungan murni (tanggal, harga, batas) tanpa database. Semua jam memakai WIB, semua waktu berupa milidetik.
export const MENIT = 60e3;
export const JAM = 60 * MENIT;
const HARI = 24 * JAM;

export const ATURAN_AWAL = {
  biayaLayanan: 5000,
  biayaAplikasi: 2000,
  ppn: 11,
  komisi: 10,
  batasBayarMenit: 5,
  durasiJam: 2,
  batasUbahHari: 1,
  batasTelatMenit: 15,
  maksHari: 7,
  refundHariSama: false,
};

export const BANK = ['BCA', 'BNI', 'BRI', 'Mandiri', 'BSI', 'GoPay', 'DANA'];

export class Gagal extends Error {
  constructor(status, pesan, data) {
    super(pesan);
    this.status = status;
    this.data = data;
  }
}

export function teks(nilai, nama, maks = 200, wajib = true) {
  if (nilai === undefined || nilai === null || nilai === '') {
    if (wajib) throw new Gagal(400, `${nama} wajib diisi.`);
    return '';
  }
  if (typeof nilai !== 'string') throw new Gagal(400, `${nama} harus berupa teks.`);
  const hasil = nilai.trim();
  if (wajib && !hasil) throw new Gagal(400, `${nama} wajib diisi.`);
  if (hasil.length > maks) throw new Gagal(400, `${nama} maksimal ${maks} karakter.`);
  return hasil;
}

export function angka(nilai, nama, min, maks) {
  if (!Number.isInteger(nilai) || nilai < min || nilai > maks) {
    throw new Gagal(400, `${nama} harus angka ${min} sampai ${maks}.`);
  }
  return nilai;
}

export function pilihan(nilai, nama, daftar) {
  if (!daftar.includes(nilai)) throw new Gagal(400, `${nama} harus salah satu dari: ${daftar.join(', ')}.`);
  return nilai;
}

// Dipakai juga sebagai bagian path dokumen, jadi garis miring tidak boleh lolos.
export function idDokumen(nilai, nama) {
  if (typeof nilai !== 'string' || !/^[\w-]{1,128}$/.test(nilai)) throw new Gagal(400, `${nama} tidak valid.`);
  return nilai;
}

export const tanggalWib = (ms = Date.now()) => new Date(ms + 7 * JAM).toISOString().slice(0, 10);
export const waktu = (tanggal, jam) => Date.parse(`${tanggal}T${String(jam).padStart(2, '0')}:00:00+07:00`);
export const tambahHari = (tanggal, n) => tanggalWib(waktu(tanggal, 12) + n * HARI);
// Minggu pencairan berjalan Senin sampai Minggu.
export const seninDari = (tanggal) => tambahHari(tanggal, -((new Date(`${tanggal}T00:00:00Z`).getUTCDay() + 6) % 7));
export const rupiah = (n) => `Rp${n.toLocaleString('id-ID')}`;
export const jamTeks = (jam) => `${String(jam).padStart(2, '0')}:00`;

export function cekTanggal(tanggal) {
  if (typeof tanggal !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(tanggal) || !(waktu(tanggal, 12) > 0) || tambahHari(tanggal, 0) !== tanggal) {
    throw new Gagal(400, 'Tanggal harus berformat YYYY-MM-DD.');
  }
  return tanggal;
}

export function jamBukaPada(studio, tanggal) {
  const hari = new Date(`${tanggal}T00:00:00Z`).getUTCDay();
  if (hari === 5) return studio.jamBuka.jumat;
  return hari === 0 || hari === 6 ? studio.jamBuka.akhirPekan : studio.jamBuka.seninKamis;
}

export const jamSesi = (jam, durasi) => Array.from({ length: durasi }, (_, i) => jam + i);

// Slot yang ditahan booking belum bayar otomatis kosong begitu lewat batas bayarnya.
export const slotKosong = (isi, now = Date.now()) => !isi || (Boolean(isi.sampai) && isi.sampai < now);

export function jamMulaiKosong(studio, tanggal, isiJam, aturan, now = Date.now()) {
  const [buka, tutup] = jamBukaPada(studio, tanggal);
  const hasil = [];
  for (let jam = buka; jam + aturan.durasiJam <= tutup; jam++) {
    if (waktu(tanggal, jam) > now && jamSesi(jam, aturan.durasiJam).every((j) => slotKosong(isiJam?.[j], now))) hasil.push(jam);
  }
  return hasil;
}

export function cekJadwal(studio, room, tanggal, jam, aturan, now = Date.now()) {
  cekTanggal(tanggal);
  angka(jam, 'Jam mulai', 0, 23);
  if (!studio?.aktif) throw new Gagal(409, 'Studio ini sedang tidak tersedia.', { alasan: studio?.alasanNonaktif });
  if (!room?.dibuka) throw new Gagal(409, 'Room ini lagi ditutup.');
  const [buka, tutup] = jamBukaPada(studio, tanggal);
  if (jam < buka || jam + aturan.durasiJam > tutup) throw new Gagal(400, `Studio buka jam ${jamTeks(buka)}–${jamTeks(tutup)}.`);
  if (waktu(tanggal, jam) <= now) throw new Gagal(400, 'Jam ini sudah lewat.');
  if (tanggal > tambahHari(tanggalWib(now), aturan.maksHari)) {
    throw new Gagal(400, `Booking dibuka sampai ${aturan.maksHari} hari ke depan.`);
  }
}

export function hitungBiaya(sewaPerJam, aturan) {
  const sewa = sewaPerJam * aturan.durasiJam;
  const ppn = Math.round((sewa * aturan.ppn) / 100);
  const { biayaLayanan, biayaAplikasi } = aturan;
  const komisi = Math.round((sewa * aturan.komisi) / 100);
  return { sewaPerJam, sewa, biayaLayanan, biayaAplikasi, ppn, total: sewa + biayaLayanan + biayaAplikasi + ppn, komisi };
}

export const batasUbah = (b) => tambahHari(b.tanggal, -b.aturan.batasUbahHari);
export const bisaUbah = (b, now = Date.now()) => tanggalWib(now) <= batasUbah(b);
export const bisaBatal = (b, now = Date.now()) => bisaUbah(b, now) || (b.aturan.refundHariSama && now < b.mulai);
export const batasTelat = (b) => b.mulai + b.aturan.batasTelatMenit * MENIT;

// shortcut: cuma melewati Sabtu dan Minggu, tambahkan daftar libur nasional kalau batas kirim harus persis
export function tambahHariKerja(tanggal, n) {
  while (n > 0) {
    tanggal = tambahHari(tanggal, 1);
    if (![0, 6].includes(new Date(`${tanggal}T00:00:00Z`).getUTCDay())) n--;
  }
  return tanggal;
}

const rapikanNama = (nama) => nama.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const namaCocok = (a, b) => rapikanNama(a) === rapikanNama(b);

export function cekRekening(r) {
  const nomor = teks(r?.nomor, 'Nomor rekening', 30).replace(/[\s-]/g, '');
  if (!/^\d{8,20}$/.test(nomor)) throw new Gagal(400, 'Nomor rekening cuma boleh angka, 8–20 digit.');
  return { bank: pilihan(r.bank, 'Bank atau e-wallet', BANK), nomor, nama: teks(r.nama, 'Nama pemilik rekening', 100) };
}
