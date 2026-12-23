import { config } from '../config.js';
import { migrate, openDb } from '../db/client.js';

const email = process.argv[2];
if (!email) {
  console.error('Usage: npm run make-admin -- <email>');
  process.exit(1);
}
const db = openDb(config.dbPath);
migrate(db);
const info = db.prepare('UPDATE users SET is_admin = 1 WHERE email = ?').run(email.trim().toLowerCase());
if (info.changes === 0) {
  console.error(`No user with email ${email}. Register the account first, then retry.`);
  process.exit(1);
}
console.log(`Admin flag set for ${email}.`);