// Reading the stored year data of the data forms. Department stores belong to a department; institute-level stores
// ("I:…", e.g. the institute budget or the governance bodies) are kept once, under a fixed id, for every department.
import mongoose from 'mongoose';
import { NbaYearData } from '../../models/index.js';
import { isInstituteStore } from './specs.js';

/** The record owner of institute-level stores ("I:…"): one fixed id instead of a department. */
export const INSTITUTE = new mongoose.Types.ObjectId('000000000000000000000000');
export const ownerOf = (deptId, store) => (isInstituteStore(store) ? INSTITUTE : deptId);

/** Stored year data of some stores: { store: { '2026-27': {…} } }. Institute-level stores are shared by all departments. */
export async function yearData(deptId, stores) {
  if (!stores.length) return {};
  const inst = stores.filter(isInstituteStore); const own = stores.filter((x) => !isInstituteStore(x));
  const docs = await NbaYearData.find({ $or: [{ department: deptId, code: { $in: own } }, ...(inst.length ? [{ department: INSTITUTE, code: { $in: inst } }] : [])] }).select('code year values').lean();
  const out = {};
  for (const d of docs) (out[d.code] = out[d.code] || {})[d.year] = d.values || {};
  return out;
}

