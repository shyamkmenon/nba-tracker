// A department's PSOs and PEOs can change from one academic year to the next. Each change is a version of the
// DepartmentOutcomes document (fromYear '' = the first one). The version for a year = the latest with fromYear <= year.
import { DepartmentOutcomes } from '../../models/index.js';
import { pickVersion } from './versionRules.js';

export { pickVersion };

/** The department's PSOs / PEOs in force for a year (lean). year '' or null = the latest. */
export async function outcomesFor(deptId, setId, year) {
  if (!setId) return null;
  const docs = await DepartmentOutcomes.find({ department: deptId, outcomeSet: setId }).lean();
  return pickVersion(docs, year || '9999-99');
}

/**
 * Writes the PSOs / PEOs of a year as a version from that year, when they differ from the version in force.
 * Outcomes with the same code keep their id, PIs and competencies, so CO–PSO mappings carry on.
 * list: [{ type: 'PSO'|'PEO', code, title, statement }]. Returns 'unchanged' | 'created' | 'updated'.
 */
export async function writeYearVersion(deptId, setId, year, list) {
  const docs = await DepartmentOutcomes.find({ department: deptId, outcomeSet: setId });
  const cur = pickVersion(docs, year);
  const norm = (xs) => xs.filter((o) => ['PSO', 'PEO'].includes(o.type)).map((o) => `${o.type}|${String(o.code).trim()}|${String(o.statement || '').trim()}|${String(o.title || '').trim()}`).sort().join('\n');
  if (cur && norm(cur.outcomes) === norm(list)) return 'unchanged';
  const old = Object.fromEntries((cur?.outcomes || []).map((o) => [`${o.type}|${o.code}`, o]));
  const outcomes = list.map((o, i) => {
    const prev = old[`${o.type}|${o.code}`];
    const base = prev ? (prev.toObject ? prev.toObject() : prev) : {};
    return { ...base, type: o.type, code: o.code, title: o.title || base.title || '', statement: o.statement, sortOrder: i };
  });
  const same = docs.find((d) => (d.fromYear || '') === year);
  if (same) { same.outcomes = outcomes; await same.save(); return 'updated'; }
  if (!docs.length) { await DepartmentOutcomes.create({ department: deptId, outcomeSet: setId, fromYear: '', outcomes }); return 'created'; }
  await DepartmentOutcomes.create({ department: deptId, outcomeSet: setId, fromYear: year, outcomes });
  return 'created';
}
