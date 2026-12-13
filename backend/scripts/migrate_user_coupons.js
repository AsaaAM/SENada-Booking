require('dotenv').config();
const db = require('../config/db');

async function migrate() {
  try {
    console.log('Running user coupons and points migration...');

    // 1. Create user_coupons table
    await db.query(`
      CREATE TABLE IF NOT EXISTS user_coupons (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        kode VARCHAR(50) NOT NULL UNIQUE,
        judul VARCHAR(255) NOT NULL,
        tipe ENUM('diskon', 'gratis_item') DEFAULT 'diskon',
        diskon_persen INT DEFAULT 0,
        poin_ditukar INT NOT NULL DEFAULT 0,
        status ENUM('Aktif', 'Sudah Dipakai', 'Kedaluwarsa') DEFAULT 'Aktif',
        booking_id INT NULL,
        tanggal_dapat TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        tanggal_kadaluarsa DATE NULL,
        used_at TIMESTAMP NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE SET NULL
      )
    `);
    console.log('Table user_coupons checked/created');

    // 2. Check bookings columns for poin_earned
    const [bookingCols] = await db.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'bookings'`,
      [process.env.DB_NAME]
    );
    const existingBookingCols = bookingCols.map(c => c.COLUMN_NAME);

    if (!existingBookingCols.includes('poin_earned')) {
      await db.query(`ALTER TABLE bookings ADD COLUMN poin_earned INT DEFAULT 0`);
      console.log('Added poin_earned to bookings');
    }

    console.log('User coupons & points migration completed successfully!');
    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  }
}

migrate();
