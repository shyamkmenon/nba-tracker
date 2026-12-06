// npm run db:update  → brings the database in server/.env up to date with this code (safe to run many times).
// npm run db:status  → only shows the database version and the code version.
import 'dotenv/config';
import mongoose from 'mongoose';
import { prepareDns } from '../src/config/db.js';
import { migrate, dbStatus } from '../src/services/migrate.js';

const onlyStatus = process.argv.includes('--status');
const uri = process.env.MONGO_URI;
if (!uri) { console.log('MONGO_URI is missing in server/.env'); process.exit(1); }
try {
  const note = await prepareDns(uri);
  if (note) console.log(note);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 20000 });
  console.log(`Database: "${mongoose.connection.name}"`);
  const st = await dbStatus();
  console.log(`Database version: ${st.version}   Code version: ${st.codeVersion}${st.updatedAt ? `   (last update ${new Date(st.updatedAt).toLocaleString('en-IN')})` : ''}`);
  if (onlyStatus) {
    console.log(st.version >= st.codeVersion ? 'The database is up to date.' : 'The database is OLDER than the code. Run:  npm run db:update');
  } else {
    const r = await migrate({ quiet: true });
    if (r.changes.length) { console.log('Changes made:'); r.changes.forEach((c) => console.log(`  - ${c}`)); } else console.log('Nothing to change.');
    console.log(`The database is now at version ${r.after}.`);
  }
  await mongoose.disconnect();
  process.exit(0);
} catch (e) {
  console.log(`Database update failed: ${e?.message || e}`);
  console.log('Check that MongoDB is running (or the Atlas link in server/.env), then try again. Your data is not changed by a failed update.');
  process.exit(1);
}
