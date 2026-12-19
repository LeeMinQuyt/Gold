require('dotenv').config({ path: process.env.ENV_FILE || require('node:path').resolve(__dirname, '../../../../.env') });
const bcrypt = require('bcryptjs');
const { pool } = require('../db/pool');

async function main() {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const fullName = (process.env.ADMIN_NAME || '').trim();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !fullName || password.length < 12) {
    throw new Error('Set ADMIN_EMAIL, ADMIN_NAME and ADMIN_PASSWORD (at least 12 characters) in the command environment.');
  }
  const [[existing]] = await pool.execute('SELECT id FROM admin_users WHERE email = ? LIMIT 1', [email]);
  if (existing) throw new Error('Admin email already exists; no password or role was changed.');
  const hash = await bcrypt.hash(password, 12);
  await pool.execute("INSERT INTO admin_users (full_name, email, password_hash, role, status) VALUES (?, ?, ?, 'OWNER', 'ACTIVE')", [fullName, email, hash]);
  console.log(`Created OWNER account: ${email}`);
}
main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => pool.end());
