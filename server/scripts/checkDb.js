// Checks that the database in server/.env can be reached. Exit code 0 = OK.
// On failure it prints the real error and a hint (local MongoDB or MongoDB Atlas).
import 'dotenv/config';
import mongoose from 'mongoose';
import { prepareDns } from '../src/config/db.js';

const uri = process.env.MONGO_URI;
if (!uri) { console.log('MONGO_URI is missing in server/.env'); process.exit(1); }
const atlas = uri.startsWith('mongodb+srv://') || uri.includes('mongodb.net');
try {
  const note = await prepareDns(uri);
  if (note) console.log(note);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: atlas ? 20000 : 5000 });
  const n = await mongoose.connection.db.collection('users').countDocuments();
  console.log(`Database OK: "${mongoose.connection.name}" (${n} user account${n === 1 ? '' : 's'}).`);
  await mongoose.disconnect();
} catch (e) {
  const msg = String(e?.message || e);
  console.log(`Cannot reach the database at ${uri.replace(/\/\/[^@]*@/, '//***@')}`);
  console.log(`Error: ${msg}`);
  if (!atlas) {
    console.log('Is MongoDB installed and running? (Windows: Services -> "MongoDB Server" -> Start)');
  } else if (/bad auth|authentication failed/i.test(msg)) {
    console.log('Hint: the user name or password in the link is wrong (Atlas -> Database Access). Use only letters and digits in the password.');
  } else if (/querySrv|ENOTFOUND|ECONNREFUSED|ETIMEOUT|EAI_AGAIN/i.test(msg)) {
    console.log('Hint: this network cannot look up the Atlas address (DNS). Try another network (e.g. a mobile hotspot),');
    console.log('      or use the "standard connection string" (mongodb://...) from Atlas instead of mongodb+srv://.');
  } else if (/whitelist|IP|not authorized|Server selection timed out|ReplicaSetNoPrimary/i.test(msg)) {
    console.log('Hint: Atlas -> Network Access must allow 0.0.0.0/0 (wait 1-2 minutes after adding it).');
    console.log('      If it is allowed, the college firewall may block port 27017 - try a mobile hotspot to confirm.');
  }
  process.exit(1);
}
