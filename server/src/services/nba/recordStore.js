// R3: database helpers for the records (shared by the records routes, the workspaces, the QAR and the SAR).
import { NbaRecord, NbaRecordSetting, Evidence } from '../../models/index.js';
import { catalog, keysOf, evidenceLine, recordProblems, countStates } from './records.js';

const S = (x) => String(x?._id ?? x ?? '');

/** The PC's switches for a department: Map key → setting (lean). */
export async function settingsOf(deptId) {
  const list = await NbaRecordSetting.find({ department: deptId }).lean();
  return new Map(list.map((x) => [x.key, x]));
}

/** The record states of a department and CAY: Map key → record (lean). */
export async function statesOf(deptId, cay, filter = {}) {
  const list = await NbaRecord.find({ department: deptId, cay, ...filter }).lean();
  return new Map(list.map((x) => [x.key, x]));
}

/** (QAR / SAR) the record lines of every sub-criterion: Map workspace code → [{ fileNo, title, status }]. */
export async function recordLinesFor(deptId, cay) {
  const states = await statesOf(deptId, cay);
  const fileIds = [...states.values()].flatMap((r) => r.files || []);
  const names = new Map((fileIds.length ? await Evidence.find({ _id: { $in: fileIds } }).select('filename').lean() : []).map((e) => [S(e._id), e.filename]));
  const out = new Map();
  for (const sec of catalog().sections) {
    for (const row of sec.rows) {
      for (const x of row.records) {
        const st = states.get(x.key);
        if (!st) continue;
        const line = evidenceLine({ ...x, section: sec, row }, st, (st.files || []).map((id) => names.get(S(id))).filter(Boolean));
        if (line) (out.get(sec.ws) || out.set(sec.ws, []).get(sec.ws)).push(line);
      }
    }
  }
  return out;
}

/** (readiness) record counts of every sub-criterion: Map workspace code → { total, available, notAvailable, notSet, pct }. */
export async function recordCountsFor(deptId, cay) {
  const states = await statesOf(deptId, cay);
  const codes = [...new Set(catalog().sections.map((s) => s.ws))];
  return new Map(codes.map((c) => [c, countStates(keysOf(c), (k) => states.get(k))]));
}

/** (submission check) what the records of a sub-criterion still need ([] = nothing). */
export async function recordIssues(deptId, cay, code) {
  const keys = keysOf(code);
  if (!keys.length) return [];
  const states = await statesOf(deptId, cay, { code });
  return recordProblems(keys, (k) => states.get(k));
}

