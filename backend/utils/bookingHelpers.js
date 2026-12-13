const bcrypt = require('bcryptjs');
const db = require('../config/db');

let _schemaReadyPromise = null;

const DEFAULT_ROOMS_TEMPLATE = [
  {
    nama_room: 'Room 1 - Reguler A',
    tipe_room: 'Reguler',
    deskripsi: 'Ruang latihan standar kedap suara dengan peralatan lengkap untuk latihan rutin band.',
    kapasitas: 5,
    extra_price: 0,
  },
  {
    nama_room: 'Room 2 - Reguler B',
    tipe_room: 'Reguler',
    deskripsi: 'Ruang latihan standar ber-AC yang nyaman untuk latihan akustik maupun band.',
    kapasitas: 5,
    extra_price: 0,
  },
  {
    nama_room: 'Room 3 - Deluxe Band',
    tipe_room: 'Deluxe',
    deskripsi: 'Ruang latihan lebih luas dengan sound system bertenaga untuk full band.',
    kapasitas: 8,
    extra_price: 20000,
  },
  {
    nama_room: 'Room 4 - Recording & Vocal',
    tipe_room: 'Recording',
    deskripsi: 'Ruang akustik khusus untuk rekaman vokal, podcast, dan produksi demo.',
    kapasitas: 4,
    extra_price: 30000,
  },
  {
    nama_room: 'Room 5 - VIP Pro Suite',
    tipe_room: 'VIP',
    deskripsi: 'Ruang studio premium berkapasitas besar dengan instrumen dan audio kelas profesional.',
    kapasitas: 12,
    extra_price: 50000,
  },
];

function buildStudioEmailSlugCandidates(namaStudio, studioId) {
  const rawWords = String(namaStudio || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const meaningfulWords =
    rawWords.length > 1 && rawWords[0] === 'studio' ? rawWords.slice(1) : rawWords;

  const first = meaningfulWords[0] || `studio${studioId}`;
  const candidates = [`admin.${first}@senada.com`];

  if (meaningfulWords.length >= 2) {
    candidates.push(`admin.${meaningfulWords[0]}${meaningfulWords[1]}@senada.com`);
  }
  const fullJoined = meaningfulWords.join('');
  if (fullJoined && !candidates.includes(`admin.${fullJoined}@senada.com`)) {
    candidates.push(`admin.${fullJoined}@senada.com`);
  }
  candidates.push(`admin.${first}${studioId}@senada.com`);
  return candidates;
}

async function resolveAvailableStudioAdminEmail(namaStudio, studioId, excludeUserId = null) {
  const candidates = buildStudioEmailSlugCandidates(namaStudio, studioId);
  for (const candidate of candidates) {
    const [rows] = excludeUserId
      ? await db.query('SELECT id FROM users WHERE email = ? AND id != ? LIMIT 1', [candidate, excludeUserId])
      : await db.query('SELECT id FROM users WHERE email = ? LIMIT 1', [candidate]);
    if (rows.length === 0) {
      return candidate;
    }
  }
  return `admin.studio${studioId}@senada.com`;
}

async function seedDefaultRoomsAndAdminForStudio(studio) {
  const studioId = studio.id;
  const basePrice = parseFloat(studio.harga_per_jam) || 100000;

  // 1. Seed 5 default rooms if studio has no rooms yet
  const [roomCountRows] = await db.query(
    'SELECT COUNT(*) AS cnt FROM studio_rooms WHERE studio_id = ?',
    [studioId]
  );
  if ((roomCountRows[0]?.cnt || 0) === 0) {
    for (const tpl of DEFAULT_ROOMS_TEMPLATE) {
      await db.query(
        `INSERT INTO studio_rooms (studio_id, nama_room, tipe_room, deskripsi, kapasitas, harga_per_jam, status)
         VALUES (?, ?, ?, ?, ?, ?, 'Tersedia')`,
        [studioId, tpl.nama_room, tpl.tipe_room, tpl.deskripsi, tpl.kapasitas, basePrice + tpl.extra_price]
      );
    }
  }

  // 2. Seed or migrate studio_admin account using studio name (e.g. admin.sonic@senada.com)
  const [existingAdmin] = await db.query(
    `SELECT id, email FROM users WHERE role = 'studio_admin' AND studio_id = ? LIMIT 1`,
    [studioId]
  );
  if (existingAdmin.length === 0) {
    const defaultEmail = await resolveAvailableStudioAdminEmail(studio.nama_studio, studioId);
    const hashed = await bcrypt.hash('password123', 10);
    await db.query(
      `INSERT INTO users (nama_lengkap, email, password_hash, no_hp, poin_nada, role, studio_id)
       VALUES (?, ?, ?, '081200000000', 0, 'studio_admin', ?)`,
      [`Admin ${studio.nama_studio}`, defaultEmail, hashed, studioId]
    );
    return defaultEmail;
  }

  const currentEmail = String(existingAdmin[0].email || '');
  if (/^admin\.studio\d+@senada\.com$/i.test(currentEmail)) {
    const migratedEmail = await resolveAvailableStudioAdminEmail(
      studio.nama_studio,
      studioId,
      existingAdmin[0].id
    );
    if (migratedEmail !== currentEmail) {
      await db.query('UPDATE users SET email = ? WHERE id = ?', [migratedEmail, existingAdmin[0].id]);
    }
    return migratedEmail;
  }

  return currentEmail;
}

/**
 * Memastikan seluruh tabel & kolom tambahan tersedia:
 * - users.role mendukung 'studio_admin' + users.studio_id
 * - studio_rooms (5 room per studio)
 * - schedules.room_id
 * - bookings.kode_transaksi, room_id, user_rating, user_review, rated_at
 */
async function ensureBookingTransactionCodeColumn() {
  if (!_schemaReadyPromise) {
    _schemaReadyPromise = (async () => {
      const dbName = process.env.DB_NAME;

      // 1. Users table: role enum + studio_id
      const [userCols] = await db.query(
        `SELECT COLUMN_NAME, COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users'`,
        [dbName]
      );
      const roleCol = userCols.find((c) => c.COLUMN_NAME === 'role');
      if (roleCol && !String(roleCol.COLUMN_TYPE).includes('studio_admin')) {
        await db.query(
          `ALTER TABLE users MODIFY COLUMN role ENUM('user', 'admin', 'studio_admin') DEFAULT 'user'`
        );
      }
      if (!userCols.some((c) => c.COLUMN_NAME === 'studio_id')) {
        await db.query(`ALTER TABLE users ADD COLUMN studio_id INT NULL`);
      }

      // 2. studio_rooms table
      await db.query(`
        CREATE TABLE IF NOT EXISTS studio_rooms (
          id INT AUTO_INCREMENT PRIMARY KEY,
          studio_id INT NOT NULL,
          nama_room VARCHAR(120) NOT NULL,
          tipe_room VARCHAR(80) DEFAULT 'Reguler',
          deskripsi TEXT,
          kapasitas INT DEFAULT 5,
          harga_per_jam DECIMAL(10,2) NOT NULL,
          status ENUM('Tersedia', 'Maintenance') DEFAULT 'Tersedia',
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (studio_id) REFERENCES studios(id) ON DELETE CASCADE
        )
      `);

      // 3. schedules.room_id
      const [schedCols] = await db.query(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'schedules'`,
        [dbName]
      );
      if (!schedCols.some((c) => c.COLUMN_NAME === 'room_id')) {
        await db.query(`ALTER TABLE schedules ADD COLUMN room_id INT NULL`);
      }

      // 4. bookings extra columns
      const [cols] = await db.query(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'bookings'`,
        [dbName]
      );
      const existing = cols.map((c) => c.COLUMN_NAME);

      if (!existing.includes('kode_transaksi')) {
        await db.query(`ALTER TABLE bookings ADD COLUMN kode_transaksi VARCHAR(40) UNIQUE NULL`);
      }
      if (!existing.includes('room_id')) {
        await db.query(`ALTER TABLE bookings ADD COLUMN room_id INT NULL`);
      }
      if (!existing.includes('user_rating')) {
        await db.query(`ALTER TABLE bookings ADD COLUMN user_rating TINYINT NULL`);
      }
      if (!existing.includes('user_review')) {
        await db.query(`ALTER TABLE bookings ADD COLUMN user_review TEXT NULL`);
      }
      if (!existing.includes('rated_at')) {
        await db.query(`ALTER TABLE bookings ADD COLUMN rated_at TIMESTAMP NULL`);
      }

      // 5. Seed 5 rooms & default studio_admin for every existing studio
      const [studios] = await db.query('SELECT id, nama_studio, harga_per_jam FROM studios');
      for (const s of studios) {
        await seedDefaultRoomsAndAdminForStudio(s);
      }

      // 6. Backfill kode_transaksi on old bookings
      const [missingRows] = await db.query(
        `SELECT id, tanggal_booking, created_at FROM bookings WHERE kode_transaksi IS NULL OR kode_transaksi = ''`
      );
      for (const row of missingRows) {
        const dateStr = formatDateStr(row.tanggal_booking || row.created_at) || '20260101';
        const compactDate = dateStr.replace(/-/g, '').substring(0, 8);
        const code = `SND-${compactDate}-${String(row.id).padStart(4, '0')}`;
        await db.query(`UPDATE bookings SET kode_transaksi = ? WHERE id = ?`, [code, row.id]);
      }

      // 7. Backfill room_id on old bookings with studio's first room
      await db.query(`
        UPDATE bookings b
        SET b.room_id = (
          SELECT r.id FROM studio_rooms r WHERE r.studio_id = b.studio_id ORDER BY r.id ASC LIMIT 1
        )
        WHERE b.room_id IS NULL
      `);
    })().catch((err) => {
      _schemaReadyPromise = null;
      throw err;
    });
  }
  return _schemaReadyPromise;
}

/**
 * Menghasilkan kode transaksi unik dengan format SND-YYYYMMDD-XXXX.
 */
async function generateUniqueTransactionCode(connection, dateStr) {
  const cleanDate = (dateStr || new Date().toISOString().slice(0, 10)).replace(/-/g, '').substring(0, 8);
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  for (let attempt = 0; attempt < 10; attempt++) {
    let suffix = '';
    for (let i = 0; i < 4; i++) {
      suffix += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    const candidate = `SND-${cleanDate}-${suffix}`;
    const [existing] = await connection.query(
      'SELECT id FROM bookings WHERE kode_transaksi = ? LIMIT 1',
      [candidate]
    );
    if (existing.length === 0) {
      return candidate;
    }
  }

  return `SND-${cleanDate}-${Date.now().toString(36).toUpperCase().slice(-5)}`;
}

const formatDateStr = (dateVal) => {
  if (!dateVal) return '';
  if (typeof dateVal === 'string') return dateVal.substring(0, 10);
  if (dateVal instanceof Date) {
    const year = dateVal.getFullYear();
    const month = String(dateVal.getMonth() + 1).padStart(2, '0');
    const day = String(dateVal.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return String(dateVal).substring(0, 10);
};

const normalizeTime = (timeStr) => {
  if (!timeStr) return '00:00:00';
  const parts = timeStr.toString().trim().split(':');
  const h = (parts[0] || '00').padStart(2, '0');
  const m = (parts[1] || '00').padStart(2, '0');
  const s = (parts[2] || '00').padStart(2, '0');
  return `${h}:${m}:${s}`;
};

/**
 * Menghitung status kategori realtime (Menunggu Konfirmasi / Berlangsung / Selesai / Dibatalkan)
 * serta kelayakan pembatalan untuk sebuah baris booking.
 */
function enrichBookingRealtime(b, now = new Date()) {
  let kategori = 'Berlangsung';

  const dateStr = formatDateStr(b.tanggal_booking);
  const startJamNorm = normalizeTime(b.jam_mulai);
  const startDateTime = new Date(`${dateStr}T${startJamNorm}`);

  let endDateTime;
  if (b.jam_selesai) {
    const endJamNorm = normalizeTime(b.jam_selesai);
    endDateTime = new Date(`${dateStr}T${endJamNorm}`);
  } else {
    const jamMulaiInt = parseInt((b.jam_mulai || '00').split(':')[0], 10);
    const jamSelesaiInt = jamMulaiInt + (b.durasi || 1);
    endDateTime = new Date(`${dateStr}T${jamSelesaiInt.toString().padStart(2, '0')}:00:00`);
  }

  if (b.status_pembayaran === 'Dibatalkan') {
    kategori = 'Dibatalkan';
  } else if (now > endDateTime) {
    kategori = 'Selesai';
  } else if (b.status_pembayaran === 'Lunas') {
    kategori = 'Berlangsung';
  } else {
    kategori = 'Menunggu Konfirmasi';
  }

  const diffMs = startDateTime.getTime() - now.getTime();
  const diffHours = diffMs / (1000 * 60 * 60);
  const canCancel = kategori !== 'Selesai' && kategori !== 'Dibatalkan' && diffHours >= 2;

  return {
    ...b,
    kategori,
    bisa_dibatalkan: canCancel,
    sisa_jam_menuju_mulai: diffHours,
    tanggal_booking_str: dateStr,
  };
}

module.exports = {
  ensureAppSchema: ensureBookingTransactionCodeColumn,
  ensureBookingTransactionCodeColumn,
  seedDefaultRoomsAndAdminForStudio,
  generateUniqueTransactionCode,
  formatDateStr,
  normalizeTime,
  enrichBookingRealtime,
};
