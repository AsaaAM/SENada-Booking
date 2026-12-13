require('dotenv').config();
const { ensureBookingTransactionCodeColumn } = require('../utils/bookingHelpers');

async function migrate() {
  try {
    console.log('Running booking ratings & transaction code migration...');
    await ensureBookingTransactionCodeColumn();
    console.log('Migration completed successfully!');
    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  }
}

migrate();
