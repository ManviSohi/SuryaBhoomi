const db = require('./db');

async function testConnection() {
  try {
    // Database se current time query kar rahe hain connection check karne ke liye
    const res = await db.query('SELECT NOW() AS current_time');
    console.log('🎉 Database connection successful!');
    console.log('Server Time from DB:', res.rows[0].current_time);
    process.exit(0);
  } catch (err) {
    console.error('❌ Database connection failed:', err.message);
    process.exit(1);
  }
}

testConnection();