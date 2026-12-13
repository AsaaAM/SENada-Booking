require('dotenv').config();
const { ensureAppSchema } = require('../utils/bookingHelpers');

async function migrate() {
  try {
    console.log('Running rooms (5 per studio) & studio_admin migration...');
    await ensureAppSchema();
    console.log('Rooms & studio_admin migration completed successfully!');
    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  }
}

migrate();
