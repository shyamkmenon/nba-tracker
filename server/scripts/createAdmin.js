// Creates the first super admin account.
//   npm run create-admin -- admin@college.ac.in "Admin Name" "a-strong-password"
import bcrypt from 'bcryptjs';
import { connectDb, disconnectDb } from '../src/config/db.js';
import { User } from '../src/models/index.js';

const [email, name, password] = process.argv.slice(2);
if (!email || !name || !password || password.length < 8) {
  console.log('Usage: npm run create-admin -- <email> "<name>" "<password of 8+ characters>"');
  process.exit(1);
}

await connectDb();
const exists = await User.findOne({ email: email.toLowerCase() });
if (exists) {
  console.log(`A user with ${email} already exists.`);
} else {
  await User.create({ email, name, passwordHash: await bcrypt.hash(password, 12), roles: ['superadmin', 'coordinator', 'faculty'] });
  console.log(`Super admin ${email} created. Sign in and change the password.`);
}
await disconnectDb();
