const db = require('../config/db');
const {
  ensureAppSchema,
  formatDateStr,
  enrichBookingRealtime,
} = require('../utils/bookingHelpers');

function resolveTargetStudioId(req) {
  if (req.user.role === 'studio_admin') {
    return req.user.studio_id;
  }
  return req.query.studio_id || req.body.studio_id || req.params.studioId || null;
}

/**
 * Dashboard lengkap khusus Admin Studio:
 * - Info studio (fasilitas, foto, rating)
 * - Statistik (menunggu konfirmasi, berlangsung, selesai, dibatalkan, total pendapatan, total ulasan, jumlah room)
 * - Daftar pesanan khusus studio tersebut
 * - Daftar room milik studio tersebut
 * - Ulasan / rating user pada studio tersebut
 */
exports.getStudioDashboard = async (req, res) => {
  try {
    await ensureAppSchema();
    const studioId = resolveTargetStudioId(req);
    if (!studioId) {
      return res.status(400).json({ success: false, message: 'Studio ID tidak ditemukan pada akun ini', data: null });
    }

    const [studios] = await db.query('SELECT * FROM studios WHERE id = ?', [studioId]);
    if (studios.length === 0) {
      return res.status(404).json({ success: false, message: 'Studio tidak ditemukan', data: null });
    }

    const studio = studios[0];
    const [facilities] = await db.query('SELECT nama_fasilitas FROM studio_facilities WHERE studio_id = ?', [studioId]);
    studio.fasilitas = facilities.map((f) => f.nama_fasilitas);

    const [images] = await db.query('SELECT foto_url FROM studio_images WHERE studio_id = ? ORDER BY id ASC', [studioId]);
    studio.foto_urls = images.map((img) => img.foto_url);
    if (studio.foto_urls.length === 0 && studio.foto_url) {
      studio.foto_urls = [studio.foto_url];
    }

    const [rooms] = await db.query(
      'SELECT * FROM studio_rooms WHERE studio_id = ? ORDER BY id ASC',
      [studioId]
    );

    const [rawBookings] = await db.query(
      `SELECT b.*, u.nama_lengkap, u.email, u.no_hp, s.nama_studio, r.nama_room, r.tipe_room
       FROM bookings b
       JOIN users u ON b.user_id = u.id
       JOIN studios s ON b.studio_id = s.id
       LEFT JOIN studio_rooms r ON b.room_id = r.id
       WHERE b.studio_id = ?
       ORDER BY b.created_at DESC, b.id DESC`,
      [studioId]
    );

    const now = new Date();
    const bookings = rawBookings.map((b) => enrichBookingRealtime(b, now));

    let pendingCount = 0;
    let activeCount = 0;
    let completedCount = 0;
    let cancelledCount = 0;
    let totalRevenue = 0;
    const reviews = [];

    for (const b of bookings) {
      if (b.kategori === 'Menunggu Konfirmasi') pendingCount++;
      else if (b.kategori === 'Berlangsung') activeCount++;
      else if (b.kategori === 'Selesai') completedCount++;
      else if (b.kategori === 'Dibatalkan') cancelledCount++;

      if (b.status_pembayaran === 'Lunas') {
        totalRevenue += parseFloat(b.total_harga) || 0;
      }

      if (b.user_rating != null) {
        reviews.push({
          booking_id: b.id,
          kode_transaksi: b.kode_transaksi,
          nama_lengkap: b.nama_lengkap,
          nama_room: b.nama_room || '-',
          user_rating: b.user_rating,
          user_review: b.user_review || '',
          rated_at: b.rated_at,
          tanggal_booking: b.tanggal_booking_str,
        });
      }
    }

    const availableRooms = rooms.filter((r) => r.status === 'Tersedia').length;

    res.json({
      success: true,
      message: 'Berhasil memuat dashboard admin studio',
      data: {
        studio,
        stats: {
          pending_count: pendingCount,
          active_count: activeCount,
          completed_count: completedCount,
          cancelled_count: cancelledCount,
          total_bookings: bookings.length,
          total_revenue: totalRevenue,
          total_reviews: reviews.length,
          total_rooms: rooms.length,
          available_rooms: availableRooms,
        },
        bookings,
        rooms,
        reviews,
      },
    });
  } catch (error) {
    console.error('Error getStudioDashboard:', error);
    res.status(500).json({ success: false, message: 'Server error: ' + error.message, data: null });
  }
};

/**
 * Konfirmasi Pemesanan & Pembayaran (Lunas) oleh Admin Studio (atau Admin Utama).
 * Otomatis mengkreditkan Poin Nada ke user saat status berubah dari Menunggu Konfirmasi -> Lunas.
 */
exports.approveStudioBooking = async (req, res) => {
  await ensureAppSchema();
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const { id } = req.params;

    const [rows] = await connection.query('SELECT * FROM bookings WHERE id = ? FOR UPDATE', [id]);
    if (rows.length === 0) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: 'Pesanan tidak ditemukan', data: null });
    }

    const booking = rows[0];
    if (req.user.role === 'studio_admin' && String(booking.studio_id) !== String(req.user.studio_id)) {
      await connection.rollback();
      return res.status(403).json({
        success: false,
        message: 'Akses ditolak: pesanan ini bukan milik studio Anda.',
        data: null,
      });
    }

    if (booking.status_pembayaran === 'Lunas') {
      await connection.rollback();
      return res.status(400).json({ success: false, message: 'Pesanan ini sudah dikonfirmasi Lunas sebelumnya.', data: null });
    }

    if (booking.status_pembayaran === 'Dibatalkan') {
      await connection.rollback();
      return res.status(400).json({ success: false, message: 'Pesanan yang sudah dibatalkan tidak dapat dikonfirmasi.', data: null });
    }

    await connection.query(`UPDATE bookings SET status_pembayaran = 'Lunas' WHERE id = ?`, [id]);

    // Kreditkan Poin Nada saat pembayaran dikonfirmasi Lunas
    const poinEarned = booking.poin_earned || Math.floor((parseFloat(booking.total_harga) || 0) / 10000);
    if (poinEarned > 0) {
      await connection.query('UPDATE users SET poin_nada = poin_nada + ? WHERE id = ?', [poinEarned, booking.user_id]);
      if (!booking.poin_earned) {
        await connection.query('UPDATE bookings SET poin_earned = ? WHERE id = ?', [poinEarned, id]);
      }
    }

    await connection.commit();
    res.json({
      success: true,
      message: `Pembayaran berhasil dikonfirmasi Lunas! (+${poinEarned} Poin Nada diberikan ke pemesan)`,
      data: { booking_id: booking.id, status_pembayaran: 'Lunas', poin_earned: poinEarned },
    });
  } catch (error) {
    await connection.rollback();
    console.error('Error approveStudioBooking:', error);
    res.status(500).json({ success: false, message: 'Server error: ' + error.message, data: null });
  } finally {
    connection.release();
  }
};

/**
 * Tolak / Batalkan Pemesanan oleh Admin Studio (atau Admin Utama).
 * Melepas slot jadwal room, mengembalikan kupon user, dan menarik poin bila sebelumnya Lunas.
 */
exports.rejectStudioBooking = async (req, res) => {
  await ensureAppSchema();
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const { id } = req.params;

    const [rows] = await connection.query('SELECT * FROM bookings WHERE id = ? FOR UPDATE', [id]);
    if (rows.length === 0) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: 'Pesanan tidak ditemukan', data: null });
    }

    const booking = rows[0];
    if (req.user.role === 'studio_admin' && String(booking.studio_id) !== String(req.user.studio_id)) {
      await connection.rollback();
      return res.status(403).json({
        success: false,
        message: 'Akses ditolak: pesanan ini bukan milik studio Anda.',
        data: null,
      });
    }

    if (booking.status_pembayaran === 'Dibatalkan') {
      await connection.rollback();
      return res.status(400).json({ success: false, message: 'Pesanan sudah berstatus Dibatalkan.', data: null });
    }

    const wasPaid = booking.status_pembayaran === 'Lunas';

    await connection.query(`UPDATE bookings SET status_pembayaran = 'Dibatalkan' WHERE id = ?`, [id]);

    if (wasPaid && booking.poin_earned && booking.poin_earned > 0) {
      await connection.query(
        'UPDATE users SET poin_nada = GREATEST(0, poin_nada - ?) WHERE id = ?',
        [booking.poin_earned, booking.user_id]
      );
    }

    if (booking.promo_kode) {
      await connection.query(
        'UPDATE user_coupons SET status = "Aktif", booking_id = NULL, used_at = NULL WHERE booking_id = ? OR (user_id = ? AND kode = ?)',
        [id, booking.user_id, booking.promo_kode]
      );
    }

    const jamMulaiInt = parseInt(booking.jam_mulai.split(':')[0], 10);
    const slotTimes = [];
    for (let i = 0; i < booking.durasi; i++) {
      slotTimes.push(`${(jamMulaiInt + i).toString().padStart(2, '0')}:00:00`);
    }
    const placeholders = slotTimes.map(() => '?').join(',');
    const dateStr = formatDateStr(booking.tanggal_booking);

    if (slotTimes.length > 0) {
      if (booking.room_id) {
        await connection.query(
          `UPDATE schedules SET status = 'Tersedia' WHERE studio_id = ? AND room_id = ? AND tanggal = ? AND jam_mulai IN (${placeholders})`,
          [booking.studio_id, booking.room_id, dateStr, ...slotTimes]
        );
      } else {
        await connection.query(
          `UPDATE schedules SET status = 'Tersedia' WHERE studio_id = ? AND tanggal = ? AND jam_mulai IN (${placeholders})`,
          [booking.studio_id, dateStr, ...slotTimes]
        );
      }
    }

    await connection.commit();
    res.json({
      success: true,
      message: 'Pesanan ditolak/dibatalkan dan slot jadwal ruangan dikembalikan ke Tersedia.',
      data: null,
    });
  } catch (error) {
    await connection.rollback();
    console.error('Error rejectStudioBooking:', error);
    res.status(500).json({ success: false, message: 'Server error: ' + error.message, data: null });
  } finally {
    connection.release();
  }
};

// --- KELOLA ROOM PER STUDIO ---

exports.getStudioRooms = async (req, res) => {
  try {
    await ensureAppSchema();
    const studioId = resolveTargetStudioId(req);
    if (!studioId) {
      return res.status(400).json({ success: false, message: 'Studio ID diperlukan', data: null });
    }
    const [rooms] = await db.query(
      'SELECT * FROM studio_rooms WHERE studio_id = ? ORDER BY id ASC',
      [studioId]
    );
    res.json({ success: true, message: 'Berhasil mengambil daftar ruangan', data: rooms });
  } catch (error) {
    console.error('Error getStudioRooms:', error);
    res.status(500).json({ success: false, message: 'Server error: ' + error.message, data: null });
  }
};

exports.createStudioRoom = async (req, res) => {
  try {
    await ensureAppSchema();
    const studioId = resolveTargetStudioId(req);
    const { nama_room, tipe_room, deskripsi, kapasitas, harga_per_jam, status } = req.body;

    if (!studioId || !nama_room || !harga_per_jam) {
      return res.status(400).json({ success: false, message: 'Nama ruangan dan harga per jam wajib diisi', data: null });
    }

    const roomStatus = status === 'Maintenance' ? 'Maintenance' : 'Tersedia';
    const [result] = await db.query(
      `INSERT INTO studio_rooms (studio_id, nama_room, tipe_room, deskripsi, kapasitas, harga_per_jam, status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        studioId,
        String(nama_room).trim(),
        tipe_room ? String(tipe_room).trim() : 'Reguler',
        deskripsi ? String(deskripsi).trim() : '',
        parseInt(kapasitas, 10) || 5,
        parseFloat(harga_per_jam),
        roomStatus,
      ]
    );

    const [inserted] = await db.query('SELECT * FROM studio_rooms WHERE id = ?', [result.insertId]);
    res.status(201).json({ success: true, message: 'Ruangan berhasil ditambahkan', data: inserted[0] });
  } catch (error) {
    console.error('Error createStudioRoom:', error);
    res.status(500).json({ success: false, message: 'Server error: ' + error.message, data: null });
  }
};

exports.updateStudioRoom = async (req, res) => {
  try {
    await ensureAppSchema();
    const { roomId } = req.params;
    const { nama_room, tipe_room, deskripsi, kapasitas, harga_per_jam, status } = req.body;

    const [rows] = await db.query('SELECT * FROM studio_rooms WHERE id = ?', [roomId]);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Ruangan tidak ditemukan', data: null });
    }

    const current = rows[0];
    if (req.user.role === 'studio_admin' && String(current.studio_id) !== String(req.user.studio_id)) {
      return res.status(403).json({ success: false, message: 'Anda tidak berhak mengubah ruangan studio lain', data: null });
    }

    const nextNama = nama_room !== undefined ? String(nama_room).trim() : current.nama_room;
    const nextTipe = tipe_room !== undefined ? String(tipe_room).trim() : current.tipe_room;
    const nextDesc = deskripsi !== undefined ? String(deskripsi).trim() : current.deskripsi;
    const nextCap = kapasitas !== undefined ? (parseInt(kapasitas, 10) || current.kapasitas) : current.kapasitas;
    const nextHarga = harga_per_jam !== undefined ? parseFloat(harga_per_jam) : current.harga_per_jam;
    const nextStatus = status === 'Maintenance' || status === 'Tersedia' ? status : current.status;

    await db.query(
      `UPDATE studio_rooms SET nama_room = ?, tipe_room = ?, deskripsi = ?, kapasitas = ?, harga_per_jam = ?, status = ? WHERE id = ?`,
      [nextNama, nextTipe, nextDesc, nextCap, nextHarga, nextStatus, roomId]
    );

    const [updated] = await db.query('SELECT * FROM studio_rooms WHERE id = ?', [roomId]);
    res.json({ success: true, message: 'Ruangan berhasil diperbarui', data: updated[0] });
  } catch (error) {
    console.error('Error updateStudioRoom:', error);
    res.status(500).json({ success: false, message: 'Server error: ' + error.message, data: null });
  }
};

exports.deleteStudioRoom = async (req, res) => {
  try {
    await ensureAppSchema();
    const { roomId } = req.params;

    const [rows] = await db.query('SELECT * FROM studio_rooms WHERE id = ?', [roomId]);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Ruangan tidak ditemukan', data: null });
    }

    const room = rows[0];
    if (req.user.role === 'studio_admin' && String(room.studio_id) !== String(req.user.studio_id)) {
      return res.status(403).json({ success: false, message: 'Anda tidak berhak menghapus ruangan studio lain', data: null });
    }

    const [countRows] = await db.query('SELECT COUNT(*) AS cnt FROM studio_rooms WHERE studio_id = ?', [room.studio_id]);
    if ((countRows[0]?.cnt || 0) <= 1) {
      return res.status(400).json({
        success: false,
        message: 'Studio harus memiliki minimal 1 ruangan aktif.',
        data: null,
      });
    }

    await db.query('DELETE FROM studio_rooms WHERE id = ?', [roomId]);
    res.json({ success: true, message: 'Ruangan berhasil dihapus', data: null });
  } catch (error) {
    console.error('Error deleteStudioRoom:', error);
    res.status(500).json({ success: false, message: 'Server error: ' + error.message, data: null });
  }
};
