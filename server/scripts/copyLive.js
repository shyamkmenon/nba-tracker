// npm run db:copy-live  → copies ALL data (users, criteria, course files, uploaded files …) from the LIVE database
// (LIVE_MONGO_URI in server/.env) into this computer's working database (MONGO_URI), then brings it up to this code's
// database version. It only READS the live database; it never writes to it.
// The working database is emptied first, so changes made there are lost.
import 'dotenv/config';
import readline from 'node:readline/promises';
import mongoose from 'mongoose';
import { prepareDns } from '../src/config/db.js';
import { migrate } from '../src/services/migrate.js';

const live = process.env.LIVE_MONGO_URI;
const work = process.env.MONGO_URI;
if (!live) { console.log('LIVE_MONGO_URI is empty in server/.env. Put the live (Render) database link there first.'); process.exit(1); }
if (!work) { console.log('MONGO_URI is missing in server/.env.'); process.exit(1); }

/** host + database name of a link, to make sure the two are not the same database */
const where = (uri) => {
  const m = /^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?([^/?]+)\/?([^?]*)/.exec(uri);
  return m ? `${m[1].toLowerCase()}/${m[2] || 'test'}` : uri;
};
if (where(live) === where(work)) {
  console.log(`STOP: MONGO_URI and LIVE_MONGO_URI are the same database (${where(work)}).`);
  console.log('Set MONGO_URI to a test database, e.g. the same Atlas link ending in /nba_tracker_dev, or a local MongoDB.');
  process.exit(1);
}

try {
  await prepareDns(live); await prepareDns(work);
  const src = await mongoose.createConnection(live, { serverSelectionTimeoutMS: 20000 }).asPromise();
  console.log(`Live database:    ${where(live)}`);
  console.log(`Working database: ${where(work)}  (will be REPLACED)`);
  const cols = (await src.db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name).filter((n) => !n.startsWith('system.'));
  let bytes = 0;
  for (const n of cols) bytes += (await src.db.command({ collStats: n }).catch(() => ({ size: 0 }))).size || 0;
  console.log(`${cols.length} collections, about ${(bytes / 1048576).toFixed(1)} MB of data.`);
  if (/mongodb\.net/.test(work) && /mongodb\.net/.test(live) && where(work).split('/')[0] === where(live).split('/')[0]) {
    console.log('Note: both are in the same Atlas cluster. The free cluster holds 512 MB in total, so the copy uses part of that space.');
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ok = process.argv.includes('--yes') ? 'YES' : await rl.question('Type YES to replace the working database with a copy of the live data: ');
  rl.close();
  if (ok.trim() !== 'YES') { console.log('Cancelled.'); process.exit(0); }

  await mongoose.connect(work, { serverSelectionTimeoutMS: 20000 });
  const dst = mongoose.connection.db;
  for (const old of await dst.listCollections({}, { nameOnly: true }).toArray()) if (!old.name.startsWith('system.')) await dst.collection(old.name).drop();
  for (const n of cols) {
    const from = src.db.collection(n); const to = dst.collection(n);
    let batch = []; let count = 0;
    for await (const doc of from.find({})) {
      batch.push(doc);
      if (batch.length >= 200) { await to.insertMany(batch, { ordered: false }); count += batch.length; batch = []; }
    }
    if (batch.length) { await to.insertMany(batch, { ordered: false }); count += batch.length; }
    if (!count) await dst.createCollection(n).catch(() => {});
    // the same indexes (unique codes etc.)
    for (const ix of await from.indexes()) {
      if (ix.name === '_id_') continue;
      const { key, name, v, ns, ...opts } = ix;
      await to.createIndex(key, { name, ...opts }).catch((e) => console.log(`  (index ${n}.${name} skipped: ${e.message})`));
    }
    console.log(`  ${n}: ${count}`);
  }
  await src.close();
  const r = await migrate({ quiet: true });
  console.log(r.changes.length ? `Database updated to this code: ${r.changes.join('; ')}` : 'Database is already at this code version.');
  console.log(`Done. The working database (${where(work)}) is now a copy of the live data, at database version ${r.after}.`);
  await mongoose.disconnect();
  process.exit(0);
} catch (e) {
  console.log(`Copy failed: ${e?.message || e}`);
  console.log('The live database was not changed. Check both links in server/.env and the internet connection, then try again.');
  process.exit(1);
}
