const db = require('../config/db');
const {
  ensureBookingTransactionCodeColumn,
  generateUniqueTransactionCode,
  formatDateStr,
  normalizeTime,
  enrichBookingRealtime,
} = require('../utils/bookingHelpers');

exports.createBooking = async (req, res) => {
  await ensureBookingTransactionCodeColumn();
  const connection = await db.getConnection();
  await connection.beginTransaction();

  try {
    const { studio_id, room_id, tanggal_booking, jam_mulai, durasi, metode_pembayaran, promo_kode } = req.body;
    const user_id = req.user.id; // from JWT

    if (!studio_id || !tanggal_booking || !jam_mulai || !durasi || !metode_pembayaran) {
      await connection.rollback();
      return res.status(400).json({ success: false, message: 'Data tidak lengkap', data: null });
    }

    const jamMulaiInt = parseInt(jam_mulai.split(':')[0], 10);
    const jamMulaiMin = parseInt(jam_mulai.split(':')[1] || '0', 10);
    const [y, m, d] = String(tanggal_booking).substring(0, 10).split('-').map(Number);
    const slotStartDate = new Date(y, m - 1, d, jamMulaiInt, jamMulaiMin, 0);
    if (isNaN(slotStartDate.getTime()) || slotStartDate <= new Date()) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: `Maaf, jadwal jam ${String(jam_mulai).substring(0, 5)} sudah terlewat dan tidak dapat dipesan.`,
        data: null
      });
    }

    const jamSelesaiInt = jamMulaiInt + durasi;
    const jam_selesai = `${jamSelesaiInt.toString().padStart(2, '0')}:00:00`;

    // 1. Cek studio & ruangan (room)
    const [studios] = await connection.query('SELECT id, nama_studio, harga_per_jam FROM studios WHERE id = ?', [studio_id]);
    if (studios.length === 0) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: 'Studio tidak ditemukan', data: null });
    }

    let selectedRoom = null;
    if (room_id) {
      const [rooms] = await connection.query(
        'SELECT * FROM studio_rooms WHERE id = ? AND studio_id = ?',
        [room_id, studio_id]
      );
      if (rooms.length === 0) {
        await connection.rollback();
        return res.status(404).json({ success: false, message: 'Ruangan (room) tidak ditemukan di studio ini', data: null });
      }
      selectedRoom = rooms[0];
    } else {
      const [rooms] = await connection.query(
        `SELECT * FROM studio_rooms WHERE studio_id = ? AND status = 'Tersedia' ORDER BY id ASC LIMIT 1`,
        [studio_id]
      );
      selectedRoom = rooms[0] || null;
    }

    if (selectedRoom && selectedRoom.status !== 'Tersedia') {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: `Maaf, "${selectedRoom.nama_room}" sedang dalam perawatan (Maintenance) dan tidak dapat dipesan.`,
        data: null
      });
    }

    const resolvedRoomId = selectedRoom ? selectedRoom.id : null;
    const harga_per_jam = selectedRoom
      ? parseFloat(selectedRoom.harga_per_jam)
      : parseFloat(studios[0].harga_per_jam);

    // 2. Cek ketersediaan slot per ruangan dengan SELECT ... FOR UPDATE untuk mencegah double booking
    const slotTimes = [];
    for (let i = 0; i < durasi; i++) {
      slotTimes.push(`${(jamMulaiInt + i).toString().padStart(2, '0')}:00:00`);
    }

    const placeholders = slotTimes.map(() => '?').join(',');
    let slots;
    if (resolvedRoomId) {
      const [found] = await connection.query(
        `SELECT id, jam_mulai, status 
         FROM schedules 
         WHERE studio_id = ? AND room_id = ? AND tanggal = ? AND jam_mulai IN (${placeholders})
         FOR UPDATE`,
        [studio_id, resolvedRoomId, tanggal_booking, ...slotTimes]
      );
      slots = found;
    } else {
      const [found] = await connection.query(
        `SELECT id, jam_mulai, status 
         FROM schedules 
         WHERE studio_id = ? AND room_id IS NULL AND tanggal = ? AND jam_mulai IN (${placeholders})
         FOR UPDATE`,
        [studio_id, tanggal_booking, ...slotTimes]
      );
      slots = found;
    }
    
    for (let slot of slots) {
      if (slot.status !== 'Tersedia') {
        await connection.rollback();
        return res.status(400).json({ success: false, message: 'Maaf, salah satu slot jadwal pada ruangan ini sudah dipesan', data: null });
      }
    }

    const existingTimes = slots.map(s => s.jam_mulai.substring(0, 8));
    for (let time of slotTimes) {
      if (!existingTimes.includes(time)) {
        await connection.query(
          `INSERT INTO schedules (studio_id, room_id, tanggal, jam_mulai, status) VALUES (?, ?, ?, ?, 'Sudah dipesan')`,
          [studio_id, resolvedRoomId, tanggal_booking, time]
        );
      } else if (resolvedRoomId) {
        await connection.query(
          `UPDATE schedules SET status = 'Sudah dipesan' WHERE studio_id = ? AND room_id = ? AND tanggal = ? AND jam_mulai = ?`,
          [studio_id, resolvedRoomId, tanggal_booking, time]
        );
      } else {
        await connection.query(
          `UPDATE schedules SET status = 'Sudah dipesan' WHERE studio_id = ? AND room_id IS NULL AND tanggal = ? AND jam_mulai = ?`,
          [studio_id, tanggal_booking, time]
        );
      }
    }

    // 3. Kalkulasi harga di server
    let harga_studio = harga_per_jam * durasi;
    let biaya_layanan = 5000;
    let diskon = 0;
    let appliedPromoKode = null;
    let matchedUserCouponId = null;

    if (promo_kode && promo_kode.trim()) {
      const cleanKode = promo_kode.trim().toUpperCase();
      const todayStr = new Date().toISOString().split('T')[0];

      // 3A. Cek apakah ini kupon dari penukaran poin user (user_coupons)
      const [userCoupons] = await connection.query('SELECT * FROM user_coupons WHERE UPPER(kode) = ? FOR UPDATE', [cleanKode]);
      if (userCoupons.length > 0) {
        const uc = userCoupons[0];

        // Kupon hanya bisa dipakai oleh akun yang menukarkannya
        if (uc.user_id != user_id) {
          await connection.rollback();
          return res.status(403).json({ success: false, message: 'Kupon ini hanya dapat digunakan oleh akun yang telah menukarkannya.', data: null });
        }

        if (uc.status !== 'Aktif') {
          await connection.rollback();
          return res.status(400).json({ success: false, message: `Kupon "${cleanKode}" sudah tidak aktif (${uc.status}).`, data: null });
        }

        if (uc.tanggal_kadaluarsa && todayStr > uc.tanggal_kadaluarsa.toString().substring(0, 10)) {
          await connection.rollback();
          return res.status(400).json({ success: false, message: 'Kupon ini sudah kedaluwarsa.', data: null });
        }

        if (uc.tipe === 'diskon') {
          diskon = (harga_studio * uc.diskon_persen) / 100;
        }
        appliedPromoKode = uc.kode;
        matchedUserCouponId = uc.id;
      } else {
        // 3B. Cek kupon umum (promos)
        const [promos] = await connection.query('SELECT * FROM promos WHERE UPPER(kode) = ?', [cleanKode]);
        if (promos.length === 0) {
          await connection.rollback();
          return res.status(400).json({ success: false, message: 'Kode kupon promo tidak ditemukan', data: null });
        }

        const promo = promos[0];

        if (!promo.aktif) {
          await connection.rollback();
          return res.status(400).json({ success: false, message: 'Kupon promo ini sedang tidak aktif', data: null });
        }

        // Validasi tanggal berlaku
        if (promo.tanggal_mulai) {
          const startStr = promo.tanggal_mulai.toString().substring(0, 10);
          if (todayStr < startStr) {
            await connection.rollback();
            return res.status(400).json({ 
              success: false, 
              message: `Kupon promo belum dapat digunakan. Periode baru dimulai pada tanggal ${startStr}.`, 
              data: null 
            });
          }
        }

        if (promo.tanggal_berakhir) {
          const endStr = promo.tanggal_berakhir.toString().substring(0, 10);
          if (todayStr > endStr) {
            await connection.rollback();
            return res.status(400).json({ 
              success: false, 
              message: `Kupon promo sudah kedaluwarsa. Periode berakhir pada tanggal ${endStr}.`, 
              data: null 
            });
          }
        }

        // Validasi 1x pemakaian per user
        const [usedBefore] = await connection.query(
          'SELECT id FROM bookings WHERE user_id = ? AND UPPER(promo_kode) = ? AND status_pembayaran != "Dibatalkan"',
          [user_id, cleanKode]
        );

        if (usedBefore.length > 0) {
          await connection.rollback();
          return res.status(400).json({ 
            success: false, 
            message: `Anda sudah pernah menggunakan kupon "${cleanKode}" sebelumnya. Setiap pengguna hanya dapat menggunakan kupon ini 1 kali.`, 
            data: null 
          });
        }

        diskon = (harga_studio * promo.diskon_persen) / 100;
        appliedPromoKode = promo.kode;
      }
    }

    let total_harga = Math.max(0, harga_studio + biaya_layanan - diskon);

    // Hitung estimasi Poin Nada (Rp 10.000 / 1 poin nada) - diberikan saat Admin Studio mengkonfirmasi Lunas
    const poinEarned = Math.floor(total_harga / 10000);

    // 4. Generate kode transaksi unik & simpan booking (Menunggu Konfirmasi Admin Studio)
    const kodeTransaksi = await generateUniqueTransactionCode(connection, tanggal_booking);
    const [result] = await connection.query(
      `INSERT INTO bookings (kode_transaksi, user_id, studio_id, room_id, tanggal_booking, jam_mulai, jam_selesai, durasi, metode_pembayaran, total_harga, status_pembayaran, promo_kode, diskon_nominal, poin_earned) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Menunggu Konfirmasi', ?, ?, ?)`,
      [kodeTransaksi, user_id, studio_id, resolvedRoomId, tanggal_booking, jam_mulai, jam_selesai, durasi, metode_pembayaran, total_harga, appliedPromoKode, diskon, poinEarned]
    );

    const bookingId = result.insertId;

    // Jika memakai kupon user_coupons, tandai sebagai sudah dipakai
    if (matchedUserCouponId) {
      await connection.query(
        `UPDATE user_coupons SET status = 'Sudah Dipakai', booking_id = ?, used_at = NOW() WHERE id = ?`,
        [bookingId, matchedUserCouponId]
      );
    }

    // 5. Schedules already updated in Step 2

    await connection.commit();
    res.status(201).json({ 
      success: true, 
      message: 'Pesanan berhasil dibuat, menunggu konfirmasi pembayaran dari Admin Studio', 
      data: {
        booking_id: bookingId,
        kode_transaksi: kodeTransaksi,
        room_id: resolvedRoomId,
        nama_room: selectedRoom?.nama_room || null,
        status_pembayaran: 'Menunggu Konfirmasi',
        total_harga,
        poin_earned: poinEarned
      } 
    });
  } catch (error) {
    await connection.rollback();
    res.status(500).json({ success: false, message: 'Server error', data: null });
  } finally {
    connection.release();
  }
};

exports.getUserBookings = async (req, res) => {
  try {
    await ensureBookingTransactionCodeColumn();
    const { userId } = req.params;
    
    // Auth check: Only owner or admin
    if (req.user.id != userId && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Akses ditolak', data: null });
    }

    const [bookings] = await db.query(
      `SELECT b.*, s.nama_studio, s.foto_url, s.lokasi, r.nama_room, r.tipe_room 
       FROM bookings b 
       JOIN studios s ON b.studio_id = s.id 
       LEFT JOIN studio_rooms r ON b.room_id = r.id
       WHERE b.user_id = ? 
       ORDER BY b.created_at DESC, b.id DESC`,
      [userId]
    );

    // Kategorisasi Mendatang/Berlangsung/Selesai/Dibatalkan secara realtime
    const now = new Date();
    const result = bookings.map((b) => enrichBookingRealtime(b, now));

    res.json({ success: true, message: 'Berhasil mengambil riwayat booking', data: result });
  } catch (error) {
    console.error('Error getUserBookings:', error);
    res.status(500).json({ success: false, message: 'Server error', data: null });
  }
};

exports.cancelBooking = async (req, res) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const { id } = req.params;

    const [bookings] = await connection.query('SELECT * FROM bookings WHERE id = ?', [id]);
    if (bookings.length === 0) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: 'Pesanan tidak ditemukan', data: null });
    }

    const booking = bookings[0];

    // Auth check: only owner or admin can cancel
    if (req.user.id !== booking.user_id && req.user.role !== 'admin') {
      await connection.rollback();
      return res.status(403).json({ success: false, message: 'Akses ditolak', data: null });
    }

    if (booking.status_pembayaran === 'Dibatalkan') {
      await connection.rollback();
      return res.status(400).json({ success: false, message: 'Pesanan sudah dibatalkan sebelumnya', data: null });
    }

    // Check 2 hours rule: Cancellation is not allowed if less than 2 hours before start
    if (req.user.role !== 'admin') {
      const now = new Date();
      const dateStr = formatDateStr(booking.tanggal_booking);
      const startJamNorm = normalizeTime(booking.jam_mulai);
      
      const startDateTime = new Date(`${dateStr}T${startJamNorm}`);
      const diffMs = startDateTime.getTime() - now.getTime();
      const diffHours = diffMs / (1000 * 60 * 60);

      if (diffHours < 2) {
        await connection.rollback();
        return res.status(400).json({ 
          success: false, 
          message: 'Pesanan tidak dapat dibatalkan karena waktu mulai kurang dari 2 jam (atau jadwal sudah lewat). Pembatalan hanya diperbolehkan minimal 2 jam sebelum mulai.', 
          data: null 
        });
      }
    }

    // 1. Update booking status to Dibatalkan
    await connection.query('UPDATE bookings SET status_pembayaran = "Dibatalkan" WHERE id = ?', [id]);

    // 2. Tarik kembali poin yang didapatkan dari booking ini (hanya jika sudah pernah Lunas / dikreditkan)
    if (booking.status_pembayaran === 'Lunas' && booking.poin_earned && booking.poin_earned > 0) {
      await connection.query(
        'UPDATE users SET poin_nada = GREATEST(0, poin_nada - ?) WHERE id = ?',
        [booking.poin_earned, booking.user_id]
      );
    }

    // 3. Kembalikan kupon user jika booking ini menggunakan kupon hasil tukar poin
    if (booking.promo_kode) {
      await connection.query(
        'UPDATE user_coupons SET status = "Aktif", booking_id = NULL, used_at = NULL WHERE booking_id = ? OR (user_id = ? AND kode = ?)',
        [id, booking.user_id, booking.promo_kode]
      );
    }

    // 4. Release schedules slots back to 'Tersedia' (scoped by room_id if present)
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
      message: 'Pesanan berhasil dibatalkan dan jadwal studio telah dikembalikan ke status Tersedia', 
      data: null 
    });
  } catch (error) {
    await connection.rollback();
    console.error('Error cancelBooking:', error);
    res.status(500).json({ success: false, message: 'Server error: ' + error.message, data: null });
  } finally {
    connection.release();
  }
};

exports.rateBooking = async (req, res) => {
  await ensureBookingTransactionCodeColumn();
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const { id } = req.params;
    const { rating, review } = req.body;

    const ratingInt = parseInt(rating, 10);
    if (isNaN(ratingInt) || ratingInt < 1 || ratingInt > 5) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: 'Rating harus berupa angka antara 1 sampai 5 bintang.',
        data: null,
      });
    }

    const [bookings] = await connection.query('SELECT * FROM bookings WHERE id = ? FOR UPDATE', [id]);
    if (bookings.length === 0) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: 'Pesanan tidak ditemukan', data: null });
    }

    const booking = bookings[0];
    if (booking.user_id != req.user.id) {
      await connection.rollback();
      return res.status(403).json({ success: false, message: 'Anda tidak berhak memberi rating pada pesanan ini', data: null });
    }

    const enriched = enrichBookingRealtime(booking);
    if (enriched.kategori !== 'Selesai') {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: 'Rating hanya dapat diberikan setelah sesi booking selesai.',
        data: null,
      });
    }

    if (booking.user_rating != null) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: 'Anda sudah memberikan rating untuk pesanan ini.',
        data: null,
      });
    }

    const cleanReview = review ? String(review).trim() : null;
    await connection.query(
      'UPDATE bookings SET user_rating = ?, user_review = ?, rated_at = NOW() WHERE id = ?',
      [ratingInt, cleanReview, id]
    );

    const [avgRows] = await connection.query(
      'SELECT ROUND(AVG(user_rating), 1) AS avg_rating, COUNT(*) AS total_reviews FROM bookings WHERE studio_id = ? AND user_rating IS NOT NULL',
      [booking.studio_id]
    );
    const newStudioRating = avgRows[0]?.avg_rating ?? ratingInt;

    await connection.query('UPDATE studios SET rating = ? WHERE id = ?', [newStudioRating, booking.studio_id]);

    await connection.commit();
    res.json({
      success: true,
      message: 'Terima kasih! Rating Anda berhasil disimpan.',
      data: {
        booking_id: booking.id,
        user_rating: ratingInt,
        user_review: cleanReview,
        studio_rating: newStudioRating,
      },
    });
  } catch (error) {
    await connection.rollback();
    console.error('Error rateBooking:', error);
    res.status(500).json({ success: false, message: 'Server error: ' + error.message, data: null });
  } finally {
    connection.release();
  }
};

