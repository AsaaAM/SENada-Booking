import express from 'express';
import { firestoreReady, getDb } from './firebase.js';
import { Gagal } from './aturan.js';
import { akun } from './akun.js';
import { webhookMidtrans } from './bayar.js';
import { sapu } from './booking.js';
import { panel } from './panel.js';
import { penyewa } from './penyewa.js';

const app = express();
app.use(express.json());
// Aman dibuka untuk semua asal: aksesnya lewat header Authorization, bukan cookie.
app.use((req, res, next) => {
  res.set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE' });
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.get('/health', async (_req, res) => {
  if (!firestoreReady()) {
    return res.json({ server: 'ok', firestore: 'not configured' });
  }
  try {
    await getDb().doc('_health/ping').get();
    res.json({ server: 'ok', firestore: 'ok' });
  } catch (err) {
    res.status(503).json({ server: 'ok', firestore: 'error', error: err.message });
  }
});

app.post('/api/webhook/midtrans', async (req, res) => {
  await webhookMidtrans(req.body);
  res.json({ ok: true });
});
app.use('/api/akun', akun);
app.use('/api/panel', panel);
app.use('/api', penyewa);

app.use((_req, _res, next) => next(new Gagal(404, 'Alamat ini nggak ada.')));
app.use((err, _req, res, _next) => {
  const status = err instanceof Gagal || err.expose ? err.status : 500; // expose: kesalahan body dari Express
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? 'Server lagi bermasalah. Coba lagi sebentar.' : err.message, ...err.data });
});

if (firestoreReady()) {
  const jalankan = () => sapu().catch((err) => console.error('Sapu gagal:', err.message)).finally(() => setTimeout(jalankan, 30e3));
  jalankan();
}

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => console.log(`Backend jalan di http://localhost:${port}`));
