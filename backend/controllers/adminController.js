const bcrypt = require('bcryptjs');
const db = require('../config/db');
const {
  ensureAppSchema,
  enrichBookingRealtime,
} = require('../utils/bookingHelpers');
const studioAdminController = require('./studioAdminController');

// BOOKINGS HISTORY (ADMIN UTAMA - SEMUA STUDIO)
exports.getAllBookings = async (req, res) => {
  try {
    await ensureAppSchema();

    const search = req.query.search ? req.query.search.toString().trim() : '';
    let sql = `
      SELECT b.*, u.nama_lengkap, u.email, u.no_hp, s.nama_studio, s.lokasi, r.nama_room, r.tipe_room
      FROM bookings b 
      JOIN users u ON b.user_id = u.id 
      JOIN studios s ON b.studio_id = s.id
      LEFT JOIN studio_rooms r ON b.room_id = r.id
    `;
    const params = [];

    if (search) {
      sql += ` WHERE b.kode_transaksi LIKE ? OR u.nama_lengkap LIKE ? OR u.email LIKE ? OR s.nama_studio LIKE ? OR r.nama_room LIKE ?`;
      const like = `%${search}%`;
      params.push(like, like, like, like, like);
    }

    sql += ` ORDER BY b.created_at DESC, b.id DESC`;

    const [bookings] = await db.query(sql, params);
    const now = new Date();
    const enriched = bookings.map((b) => enrichBookingRealtime(b, now));

    res.json({ success: true, message: 'Berhasil mengambil riwayat transaksi', data: enriched });
  } catch (error) {
    console.error('Error getAllBookings:', error);
    res.status(500).json({ success: false, message: 'Server error', data: null });
  }
};

exports.approveBooking = studioAdminController.approveStudioBooking;
exports.rejectBooking = studioAdminController.rejectStudioBooking;

// KELOLA AKUN ADMIN STUDIO (KHUSUS ADMIN UTAMA)
exports.getStudioAdmins = async (req, res) => {
  try {
    await ensureAppSchema();
    const [admins] = await db.query(`
      SELECT u.id, u.nama_lengkap, u.email, u.no_hp, u.studio_id, s.nama_studio
      FROM users u
      LEFT JOIN studios s ON u.studio_id = s.id
      WHERE u.role = 'studio_admin'
      ORDER BY u.studio_id ASC, u.id ASC
    `);
    res.json({ success: true, message: 'Berhasil mengambil daftar admin studio', data: admins });
  } catch (error) {
    console.error('Error getStudioAdmins:', error);
    res.status(500).json({ success: false, message: 'Server error: ' + error.message, data: null });
  }
};

exports.upsertStudioAdmin = async (req, res) => {
  try {
    await ensureAppSchema();
    const { studio_id, nama_lengkap, email, password, no_hp } = req.body;
    if (!studio_id || !email) {
      return res.status(400).json({ success: false, message: 'Studio dan email wajib diisi', data: null });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const [existing] = await db.query(
      `SELECT id FROM users WHERE role = 'studio_admin' AND studio_id = ? LIMIT 1`,
      [studio_id]
    );

    if (existing.length > 0) {
      const adminId = existing[0].id;
      const [conflict] = await db.query('SELECT id FROM users WHERE email = ? AND id != ? LIMIT 1', [cleanEmail, adminId]);
      if (conflict.length > 0) {
        return res.status(400).json({ success: false, message: 'Email sudah digunakan oleh akun lain', data: null });
      }
      if (password && String(password).length >= 8) {
        const hashed = await bcrypt.hash(String(password), 10);
        await db.query(
          'UPDATE users SET nama_lengkap = ?, email = ?, no_hp = ?, password_hash = ? WHERE id = ?',
          [nama_lengkap || 'Admin Studio', cleanEmail, no_hp || '081200000000', hashed, adminId]
        );
      } else {
        await db.query(
          'UPDATE users SET nama_lengkap = ?, email = ?, no_hp = ? WHERE id = ?',
          [nama_lengkap || 'Admin Studio', cleanEmail, no_hp || '081200000000', adminId]
        );
      }
      return res.json({ success: true, message: 'Akun Admin Studio berhasil diperbarui', data: { id: adminId, email: cleanEmail, studio_id } });
    } else {
      const [conflict] = await db.query('SELECT id FROM users WHERE email = ? LIMIT 1', [cleanEmail]);
      if (conflict.length > 0) {
        return res.status(400).json({ success: false, message: 'Email sudah digunakan oleh akun lain', data: null });
      }
      const rawPwd = password && String(password).length >= 8 ? String(password) : 'password123';
      const hashed = await bcrypt.hash(rawPwd, 10);
      const [ins] = await db.query(
        `INSERT INTO users (nama_lengkap, email, password_hash, no_hp, poin_nada, role, studio_id)
         VALUES (?, ?, ?, ?, 0, 'studio_admin', ?)`,
        [nama_lengkap || 'Admin Studio', cleanEmail, hashed, no_hp || '081200000000', studio_id]
      );
      return res.status(201).json({ success: true, message: 'Akun Admin Studio berhasil dibuat', data: { id: ins.insertId, email: cleanEmail, studio_id } });
    }
  } catch (error) {
    console.error('Error upsertStudioAdmin:', error);
    res.status(500).json({ success: false, message: 'Server error: ' + error.message, data: null });
  }
};

// SLOTS MANAGEMENT
exports.addSchedule = async (req, res) => {
  try {
    const { studio_id, tanggal, jam_mulai, status } = req.body;
    if (!studio_id || !tanggal || !jam_mulai) return res.status(400).json({ success: false, message: 'Data tidak lengkap', data: null });

    const [result] = await db.query(
      'INSERT INTO schedules (studio_id, tanggal, jam_mulai, status) VALUES (?, ?, ?, ?)',
      [studio_id, tanggal, jam_mulai, status || 'Tersedia']
    );
    res.status(201).json({ success: true, message: 'Jadwal berhasil ditambahkan', data: { id: result.insertId } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error', data: null });
  }
};

exports.deleteSchedule = async (req, res) => {
  try {
    const { id } = req.params;
    await db.query('DELETE FROM schedules WHERE id = ?', [id]);
    res.json({ success: true, message: 'Jadwal berhasil dihapus', data: null });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error', data: null });
  }
};
