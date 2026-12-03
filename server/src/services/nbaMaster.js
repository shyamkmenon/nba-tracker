// Loads the NBA master workbook (criteria, rubric parts, task templates, evidence files) into the database.
// Used by `npm run seed` and by the "Load the NBA structure" button on the NBA criteria page.
// Safe to run again: records are matched by code and updated; nothing is deleted.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import XLSX from 'xlsx';
import { Criterion, RubricItem, TaskTemplate, EvidenceFile } from '../models/index.js';
import { parseCriteriaSheet, parseTaskSheet, parseEvidenceSheet } from '../../scripts/lib/parseMaster.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_MASTER = path.join(here, '..', '..', '..', 'data', 'NBA_Tier1_Master.xlsx');

function sheetRows(wb, name) {
  const ws = wb.Sheets[name];
  if (!ws) throw new Error(`The workbook has no sheet named "${name}".`);
  return XLSX.utils.sheet_to_json(ws, { defval: null });
}

/** Read the workbook (a file path or a buffer) and check it. Returns the parsed parts and the problems. */
export function readMaster(source) {
  const wb = Buffer.isBuffer(source) ? XLSX.read(source, { type: 'buffer' }) : XLSX.readFile(source);
  const crit = parseCriteriaSheet(sheetRows(wb, 'Criteria master'));
  const tasks = parseTaskSheet(sheetRows(wb, 'Task templates'));
  const files = parseEvidenceSheet(sheetRows(wb, 'Evidence files'));
  const errors = [...crit.errors, ...tasks.errors];
  if (crit.total !== 1000) errors.push(`The criteria add up to ${crit.total} marks, not 1000.`);
  return { crit, tasks, files, errors };
}

async function upsert(Model, filter, data) {
  const r = await Model.updateOne(filter, { $set: data }, { upsert: true });   // archived records stay archived
  return r.upsertedCount ? 'created' : r.modifiedCount ? 'updated' : 'same';
}
const count = (list) => list.reduce((a, r) => ({ ...a, [r]: (a[r] || 0) + 1 }), { created: 0, updated: 0, same: 0 });

/** Save what readMaster found. Returns counts per kind, and codes in the database that the sheet no longer has. */
export async function saveMaster({ crit, tasks, files }) {
  const r1 = []; for (const c of crit.criteria) r1.push(await upsert(Criterion, { code: c.code }, c));
  const r2 = []; for (const it of crit.rubricItems) r2.push(await upsert(RubricItem, { criterionCode: it.criterionCode, part: it.part }, it));
  const r3 = []; for (const t of tasks.templates) r3.push(await upsert(TaskTemplate, { code: t.code }, t));
  const r4 = []; for (const f of files) r4.push(await upsert(EvidenceFile, { fileNo: f.fileNo }, f));
  const sheetCodes = new Set(crit.criteria.map((c) => c.code));
  const extra = (await Criterion.find().select('code').lean()).filter((c) => !sheetCodes.has(c.code)).map((c) => c.code);
  return { criteria: count(r1), rubric: count(r2), templates: count(r3), files: count(r4), total: crit.total, extra };
}
