// Creates server/.env from .env.example with a new random JWT_SECRET (only if .env does not exist yet).
//   npm run setup:env                      -> local MongoDB (mongodb://127.0.0.1:27017/nba_tracker)
//   npm run setup:env -- "<mongo uri>"     -> another database, e.g. MongoDB Atlas
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import crypto from 'node:crypto';

const envFile = new URL('../.env', import.meta.url);
if (existsSync(envFile)) { console.log('server/.env already exists - kept as it is.'); process.exit(0); }
let text = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
text = text.replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${crypto.randomBytes(48).toString('hex')}`);
const uri = process.argv[2];
if (uri) text = text.replace(/^MONGO_URI=.*$/m, `MONGO_URI=${uri}`);
writeFileSync(envFile, text);
console.log('server/.env created with a new secret key.');
