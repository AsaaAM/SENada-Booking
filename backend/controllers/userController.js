const db = require('../config/db');
const bcrypt = require('bcryptjs');

exports.getUserProfile = async (req, res) => {
  try {
    const { id } = req.params;
    
    if (req.user.id != id && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Akses ditolak', data: null });
    }

    const [users] = await db.query('SELECT id, nama_lengkap, email, no_hp, poin_nada, role FROM users WHERE id = ?', [id]);
    if (users.length === 0) return res.status(404).json({ success: false, message: 'User tidak ditemukan', data: null });

    const user = users[0];

    const [bookings] = await db.query('SELECT COUNT(*) as total FROM bookings WHERE user_id = ?', [id]);
    user.total_booking = bookings[0].total;

    const [favStudio] = await db.query(
      `SELECT studio_id, COUNT(studio_id) as freq 
       FROM bookings WHERE user_id = ? 
       GROUP BY studio_id ORDER BY freq DESC LIMIT 1`, [id]
    );
    
    user.studio_favorit = favStudio.length > 0 ? favStudio[0].freq : 0; 

    res.json({ success: true, message: 'Berhasil mengambil profil', data: user });
  } catch (error) {
    console.error('Error getUserProfile:', error);
    res.status(500).json({ success: false, message: 'Server error', data: null });
  }
};

exports.updateUserProfile = async (req, res) => {
  try {
    const { id } = req.params;
    const { nama_lengkap, no_hp } = req.body;

    if (req.user.id != id && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Akses ditolak', data: null });
    }

    if (!nama_lengkap || !nama_lengkap.trim()) {
      return res.status(400).json({ success: false, message: 'Nama lengkap tidak boleh kosong', data: null });
    }

    await db.query('UPDATE users SET nama_lengkap = ?, no_hp = ? WHERE id = ?', [nama_lengkap.trim(), no_hp ? no_hp.trim() : '', id]);

    const [updatedUsers] = await db.query('SELECT id, nama_lengkap, email, no_hp, poin_nada, role FROM users WHERE id = ?', [id]);
    res.json({ success: true, message: 'Profil berhasil diperbarui', data: updatedUsers[0] });
  } catch (error) {
    console.error('Error updateUserProfile:', error);
    res.status(500).json({ success: false, message: 'Server error: ' + error.message, data: null });
  }
};

exports.changePassword = async (req, res) => {
  try {
    const { id } = req.params;
    const { password_lama, password_baru } = req.body;

    if (req.user.id != id && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Akses ditolak', data: null });
    }

    if (!password_lama || !password_baru) {
      return res.status(400).json({ success: false, message: 'Kata sandi lama dan baru wajib diisi', data: null });
    }

    if (password_baru.length < 8) {
      return res.status(400).json({ success: false, message: 'Kata sandi baru minimal 8 karakter', data: null });
    }

    const [users] = await db.query('SELECT password_hash FROM users WHERE id = ?', [id]);
    if (users.length === 0) return res.status(404).json({ success: false, message: 'User tidak ditemukan', data: null });

    const isMatch = await bcrypt.compare(password_lama, users[0].password_hash);
    if (!isMatch) {
      return res.status(400).json({ success: false, message: 'Kata sandi lama tidak sesuai', data: null });
    }

    const hashedNew = await bcrypt.hash(password_baru, 10);
    await db.query('UPDATE users SET password_hash = ? WHERE id = ?', [hashedNew, id]);

    res.json({ success: true, message: 'Kata sandi berhasil diubah', data: null });
  } catch (error) {
    console.error('Error changePassword:', error);
    res.status(500).json({ success: false, message: 'Server error: ' + error.message, data: null });
  }
};

exports.redeemPoints = async (req, res) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const userId = req.user.id;
    const { reward_type, title, points, diskon_persen, tipe } = req.body;

    let rewardTitle = title || 'Voucher Spesial';
    let pointsRequired = parseInt(points, 10);
    let diskonPersen = parseInt(diskon_persen, 10) || 0;
    let rewardTipe = tipe || 'diskon';
    let prefix = 'VCHR';

    if (reward_type === 'diskon_15' || (title && title.includes('15%'))) {
      rewardTitle = 'Diskon Booking 15%';
      pointsRequired = 100;
      diskonPersen = 15;
      rewardTipe = 'diskon';
      prefix = 'NADA15';
    } else if (reward_type === 'minuman' || (title && title.toLowerCase().includes('minuman'))) {
      rewardTitle = 'Gratis 2 Botol Minuman';
      pointsRequired = 50;
      diskonPersen = 0;
      rewardTipe = 'gratis_item';
      prefix = 'MINUM';
    } else if (reward_type === 'headphone' || (title && title.toLowerCase().includes('headphone'))) {
      rewardTitle = 'Sewa Tambahan Headphone 1 Jam';
      pointsRequired = 80;
      diskonPersen = 0;
      rewardTipe = 'gratis_item';
      prefix = 'HDPH';
    }

    if (!pointsRequired || pointsRequired <= 0) {
      await connection.rollback();
      return res.status(400).json({ success: false, message: 'Jumlah poin penukaran tidak valid', data: null });
    }

    // 1. Cek saldo poin user dengan FOR UPDATE
    const [users] = await connection.query('SELECT id, poin_nada FROM users WHERE id = ? FOR UPDATE', [userId]);
    if (users.length === 0) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: 'User tidak ditemukan', data: null });
    }

    const currentPoints = users[0].poin_nada || 0;
    if (currentPoints < pointsRequired) {
      await connection.rollback();
      return res.status(400).json({ 
        success: false, 
        message: `Poin Nada tidak mencukupi. Anda memiliki ${currentPoints} Poin, dibutuhkan ${pointsRequired} Poin.`, 
        data: null 
      });
    }

    // 2. Potong poin user
    const newPoints = currentPoints - pointsRequired;
    await connection.query('UPDATE users SET poin_nada = ? WHERE id = ?', [newPoints, userId]);

    // 3. Generate kode kupon unik khusus user ini
    const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
    const couponCode = `${prefix}-${randomSuffix}`;

    // 4. Masa berlaku 30 hari
    const expiryDate = new Date();
    expiryDate.setDate(expiryDate.getDate() + 30);
    const expiryDateStr = expiryDate.toISOString().split('T')[0];

    // 5. Simpan ke tabel user_coupons
    const [insertResult] = await connection.query(
      `INSERT INTO user_coupons (user_id, kode, judul, tipe, diskon_persen, poin_ditukar, status, tanggal_kadaluarsa)
       VALUES (?, ?, ?, ?, ?, ?, 'Aktif', ?)`,
      [userId, couponCode, rewardTitle, rewardTipe, diskonPersen, pointsRequired, expiryDateStr]
    );

    await connection.commit();

    res.json({
      success: true,
      message: `Selamat! Berhasil menukarkan ${pointsRequired} Poin Nada dengan "${rewardTitle}".`,
      data: {
        coupon: {
          id: insertResult.insertId,
          kode: couponCode,
          judul: rewardTitle,
          tipe: rewardTipe,
          diskon_persen: diskonPersen,
          poin_ditukar: pointsRequired,
          status: 'Aktif',
          tanggal_kadaluarsa: expiryDateStr
        },
        sisa_poin: newPoints
      }
    });
  } catch (error) {
    await connection.rollback();
    console.error('Error redeemPoints:', error);
    res.status(500).json({ success: false, message: 'Server error: ' + error.message, data: null });
  } finally {
    connection.release();
  }
};

exports.getUserCoupons = async (req, res) => {
  try {
    const targetUserId = req.params.id ? req.params.id : req.user.id;
    if (req.user.id != targetUserId && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Akses ditolak', data: null });
    }

    const todayStr = new Date().toISOString().split('T')[0];

    // Update kupon kedaluwarsa secara otomatis
    await db.query(
      `UPDATE user_coupons SET status = 'Kedaluwarsa' 
       WHERE user_id = ? AND status = 'Aktif' AND tanggal_kadaluarsa IS NOT NULL AND tanggal_kadaluarsa < ?`,
      [targetUserId, todayStr]
    );

    const [coupons] = await db.query(
      `SELECT * FROM user_coupons WHERE user_id = ? ORDER BY id DESC`,
      [targetUserId]
    );

    const formatted = coupons.map(c => {
      let tglDapat = null;
      if (c.tanggal_dapat) {
        tglDapat = c.tanggal_dapat instanceof Date ? c.tanggal_dapat.toISOString() : String(c.tanggal_dapat);
      }
      let tglKadaluarsa = null;
      if (c.tanggal_kadaluarsa) {
        tglKadaluarsa = c.tanggal_kadaluarsa instanceof Date 
          ? c.tanggal_kadaluarsa.toISOString().substring(0, 10) 
          : String(c.tanggal_kadaluarsa).substring(0, 10);
      }
      return {
        ...c,
        tanggal_dapat: tglDapat,
        tanggal_kadaluarsa: tglKadaluarsa
      };
    });

    res.json({ success: true, message: 'Berhasil mengambil kupon user', data: formatted });
  } catch (error) {
    console.error('Error getUserCoupons:', error);
    res.status(500).json({ success: false, message: 'Server error: ' + error.message, data: null });
  }
};
