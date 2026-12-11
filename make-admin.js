/**
 * Promote an existing user to admin by email.
 *
 * Usage (from the backend folder):
 *   node make-admin.js user@example.com
 *
 * What it does:
 *   - Sets isAdmin = true
 *   - Sets role = ADMIN (kept in sync for compatibility)
 *   - That account will:
 *       • receive visitor screen / push alerts
 *       • land on the admin dashboard on login
 *       • access /admin/* routes
 *
 * Requires MONGODB_URI in .env
 */
const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const User = require('./models/user.model');
const { roles } = require('./utils/constants');

async function makeAdmin(email) {
  const MONGODB_URI = process.env.MONGODB_URI;
  if (!MONGODB_URI) {
    console.error('MONGODB_URI is not set in backend/.env');
    process.exit(1);
  }

  const normalized = String(email || '').toLowerCase().trim();
  if (!normalized || !normalized.includes('@')) {
    console.error('Please provide a valid email.');
    console.log('\nUsage:');
    console.log('  node make-admin.js user@example.com\n');
    process.exit(1);
  }

  try {
    await mongoose.connect(MONGODB_URI);
    console.log('Connected to MongoDB');

    const user = await User.findOne({ email: normalized });
    if (!user) {
      console.error(`No user found with email: ${normalized}`);
      process.exit(1);
    }

    const wasAdmin = Boolean(user.isAdmin) || String(user.role || '').toUpperCase() === 'ADMIN';
    user.isAdmin = true;
    user.role = roles.admin;
    await user.save({ validateBeforeSave: false });

    console.log(wasAdmin ? 'User was already an admin — flags refreshed.' : 'SUCCESS — user is now an admin.');
    console.log('');
    console.log('Account details:');
    console.log(`  Name     : ${user.name || '(none)'}`);
    console.log(`  Username : ${user.username || '(none)'}`);
    console.log(`  Email    : ${user.email}`);
    console.log(`  isAdmin  : ${user.isAdmin}`);
    console.log(`  role     : ${user.role}`);
    console.log('');
    console.log('They can now:');
    console.log('  - Log in and be sent to the admin dashboard');
    console.log('  - Receive visitor screen / push alerts');
    console.log('  - Use all admin pages');
    console.log('');
    console.log('Tip: set ADMIN_EMAIL in .env to this address if it should also use the Admin Login page.');
  } catch (err) {
    console.error('Error:', err.message);
    process.exit(1);
  } finally {
    try { await mongoose.disconnect(); } catch (_) {}
    console.log('Disconnected from MongoDB');
  }
}

const email = process.argv[2];
if (!email) {
  console.log('');
  console.log('Usage:');
  console.log('  node make-admin.js <email>');
  console.log('');
  console.log('Example:');
  console.log('  node make-admin.js admin@yourdomain.com');
  console.log('');
  process.exit(1);
}

makeAdmin(email);
