// Prints the MONGO_URI from server/.env (used by the backup and restore scripts).
// With --name it prints only the database name in that link (e.g. nba_tracker); with --nodb the link without the
// database name (mongorestore would otherwise restore only collections of a database with that same name).
import 'dotenv/config';
// With --live it uses LIVE_MONGO_URI (the live database) instead.
const uri = (process.argv.includes('--live') ? process.env.LIVE_MONGO_URI : process.env.MONGO_URI) || 'mongodb://127.0.0.1:27017/nba_tracker';
if (process.argv.includes('--name')) {
  const m = /^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]*)/.exec(uri);
  process.stdout.write((m && m[1]) || 'test');
} else if (process.argv.includes('--nodb')) {
  process.stdout.write(uri.replace(/^(mongodb(?:\+srv)?:\/\/[^/?]+)\/[^?]*/, '$1/'));
} else process.stdout.write(uri);
