import { createHash, timingSafeEqual } from 'node:crypto';
import { Gagal } from './aturan.js';
import { bookingRef, simpanQris, terimaBayar } from './booking.js';

const kunci = process.env.MIDTRANS_SERVER_KEY;
const alamat = process.env.MIDTRANS_PRODUCTION === '1' ? 'https://api.midtrans.com/v2' : 'https://api.sandbox.midtrans.com/v2';
// Tanpa Midtrans, pembayaran cuma bisa disimulasikan kalau dinyalakan dengan sengaja.
export const simulasi = !kunci && process.env.SIMULASI_BAYAR === '1' && process.env.NODE_ENV !== 'production';

async function midtrans(path, body) {
  const res = await fetch(alamat + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Basic ${Buffer.from(`${kunci}:`).toString('base64')}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  return res.json();
}

export async function buatQris(b) {
  if (b.status !== 'belum_bayar' || b.batasBayar <= Date.now()) throw new Gagal(409, 'Waktu bayar habis, jadi slotnya dilepas lagi.');
  if (b.qris) return b.qris;
  if (simulasi) return (await simpanQris(b.kode, { orderId: b.kode, isi: `SIMULASI:${b.kode}:${b.rincian.total}` })).qris;
  if (!kunci) throw new Gagal(503, 'Pembayaran belum disetel di server.');
  const orderId = `${b.kode}-${Date.now()}`;
  let hasil;
  try {
    hasil = await midtrans('/charge', {
      payment_type: 'qris',
      transaction_details: { order_id: orderId, gross_amount: b.rincian.total },
      custom_expiry: { expiry_duration: Math.max(1, Math.floor((b.batasBayar - Date.now()) / 60e3)), unit: 'minute' },
    });
  } catch (err) {
    console.error('Midtrans:', err.message);
  }
  if (hasil?.status_code !== '201') {
    if (hasil) console.error('Midtrans:', hasil.status_code, hasil.status_message);
    throw new Gagal(502, 'Kode QR gagal dimuat. Coba lagi, slot kamu masih disimpan.');
  }
  const gambar = hasil.actions?.find((a) => a.name === 'generate-qr-code')?.url ?? null;
  return (await simpanQris(b.kode, { orderId, isi: hasil.qr_string ?? null, gambar })).qris;
}

async function catatTransaksi(tx) {
  const lunas = tx.transaction_status === 'settlement' || (tx.transaction_status === 'capture' && tx.fraud_status === 'accept');
  const kode = /^(SND-\d{4}-\d+)-\d+$/.exec(tx.order_id)?.[1];
  if (!lunas || !kode) return;
  const pada = Date.parse(`${(tx.settlement_time ?? tx.transaction_time).replace(' ', 'T')}+07:00`);
  await terimaBayar(kode, { id: tx.transaction_id, jumlah: Math.round(Number(tx.gross_amount)), pada });
}

export async function webhookMidtrans(tx) {
  if (!kunci) throw new Gagal(404, 'Midtrans belum disetel.');
  const harusnya = createHash('sha512').update(`${tx?.order_id}${tx?.status_code}${tx?.gross_amount}${kunci}`).digest();
  const dikirim = Buffer.from(String(tx?.signature_key), 'hex');
  if (dikirim.length !== harusnya.length || !timingSafeEqual(dikirim, harusnya)) throw new Gagal(403, 'Tanda tangan salah.');
  await catatTransaksi(tx);
}

// "Sudah terlanjur bayar?": tanya langsung ke Midtrans kalau webhook-nya belum sampai.
export async function cekStatusBayar(b) {
  if (kunci && b.qris && !b.idTransaksi && !b.bayarTelat) {
    try {
      const tx = await midtrans(`/${b.qris.orderId}/status`);
      if (tx.order_id === b.qris.orderId) await catatTransaksi(tx);
    } catch (err) {
      if (err instanceof Gagal) throw err;
      console.error('Midtrans:', err.message);
      throw new Gagal(502, 'Status pembayaran belum bisa dicek. Coba lagi sebentar.');
    }
  }
  return (await bookingRef(b.kode).get()).data();
}

export const simulasiBayar = (b) => terimaBayar(b.kode, { id: `SIM-${b.kode}`, jumlah: b.rincian.total, pada: Date.now() });
