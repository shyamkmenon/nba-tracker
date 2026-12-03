import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from './env.js';

/**
 * MongoDB Atlas links (mongodb+srv://) need a DNS "SRV" lookup. On some networks and Windows set-ups this lookup is
 * refused (error "querySrv ECONNREFUSED"). Then we try public DNS servers (DNS_SERVERS in .env, else Google and
 * Cloudflare) for this app only. Returns a note when it had to switch, else ''.
 */
export async function prepareDns(uri) {
  if (!String(uri).startsWith('mongodb+srv://')) return '';
  const host = String(uri).replace(/^mongodb\+srv:\/\/(?:[^@/]*@)?/, '').split(/[/?]/)[0];
  try { await dns.promises.resolveSrv(`_mongodb._tcp.${host}`); return ''; } catch { /* try public DNS below */ }
  const servers = (process.env.DNS_SERVERS || '8.8.8.8,1.1.1.1,8.8.4.4').split(',').map((s) => s.trim()).filter(Boolean);
  dns.setServers(servers);
  try { await dns.promises.resolveSrv(`_mongodb._tcp.${host}`); return `[db] the network's DNS refused the Atlas lookup; using ${servers.join(', ')} instead`; }
  catch { return '[db] the Atlas address could not be looked up, even with public DNS (the network may block DNS). Use the standard connection string (mongodb://…) from Atlas.'; }
}

export async function connectDb(uri = env.mongoUri) {
  mongoose.set('strictQuery', true);
  const note = await prepareDns(uri);
  if (note) console.log(note);
  await mongoose.connect(uri);
  console.log(`[db] connected to ${mongoose.connection.name}`);
  return mongoose.connection;
}

export async function disconnectDb() {
  await mongoose.disconnect();
}
