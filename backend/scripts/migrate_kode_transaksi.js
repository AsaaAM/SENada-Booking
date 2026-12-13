require('dotenv').config();
const { ensureBookingTransactionCodeColumn } = require('../utils/bookingHelpers');

async function migrate() {
  try {
    console.log('Running kode_transaksi migration...');
    await ensureBookingTransactionCodeColumn();
    console.log('kode_transaksi migration completed successfully!');
    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  }
}

migrate();
