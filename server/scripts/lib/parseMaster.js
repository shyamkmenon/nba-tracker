// Reads the rows of the "NBA Tier-I Master Data" workbook (3 sheets) and turns them
// into records for the database. Pure functions: rows in, records out.
// Each row is an object keyed by the sheet's header text.

const TRIGGER_MAP = {
  'semester start': 'SEM_START',
  'mid-term': 'MID_TERM',
  'mid term': 'MID_TERM',
  'last working day': 'LAST_WORKING_DAY',
  'result date': 'RESULT_DATE',
  'year start': 'YEAR_START',
  'year end': 'YEAR_END',
  'activity date': 'EVENT',
  'event': 'EVENT'
};

const REPEAT_MAP = {
  'every semester': 'SEMESTER',
  'once': 'SEMESTER',
  'weekly': 'WEEKLY',
  'monthly': 'MONTHLY',
  'yearly': 'YEARLY',
  'on each event': 'ON_EVENT'
};

const SCORING_MAP = {
  'formula': 'FORMULA',
  'count / slab': 'COUNT_SLAB',
  'evidence': 'EVIDENCE',
  'computed + evidence': 'COMPUTED_EVIDENCE'
};

const clean = (v) => (v === undefined || v === null ? '' : String(v).trim());
const num = (v) => {
  const n = Number(clean(v));
  return Number.isFinite(n) ? n : null;
};
const list = (v) => clean(v).split(',').map((s) => s.trim()).filter(Boolean);

/** "C1 Outcome-based Curriculum (120)" -> { code: "C1", title: "Outcome-based Curriculum", maxMarks: 120 } */
export function parseCriterionLabel(label) {
  const m = clean(label).match(/^(C\d+)\s+(.+?)\s*\((\d+)\)\s*$/);
  if (!m) return null;
  return { code: m[1], title: m[2], maxMarks: Number(m[3]) };
}

export function parseCriteriaSheet(rows) {
  const errors = [];
  const criteria = new Map();   // C1..C9
  const subs = new Map();       // 1.1.1, 2.2, ...
  const rubricItems = [];

  rows.forEach((r, i) => {
    const line = i + 2; // +1 header, +1 for 1-based rows
    const code = clean(r['Code']);
    if (!code) return; // blank row
    const top = parseCriterionLabel(r['Criterion']);
    if (!top) { errors.push(`Row ${line}: cannot read criterion "${clean(r['Criterion'])}"`); return; }
    const partMarks = num(r['Part marks']);
    const subMax = num(r['Sub-criterion max']);
    if (partMarks === null || subMax === null) { errors.push(`Row ${line}: marks are not numbers`); return; }

    if (!criteria.has(top.code)) {
      criteria.set(top.code, { code: top.code, title: top.title, level: 'criterion', parentCode: null, maxMarks: top.maxMarks, order: criteria.size + 1 });
    }
    if (!subs.has(code)) {
      subs.set(code, {
        code,
        title: clean(r['Sub-criterion']),
        level: 'sub',
        parentCode: top.code,
        maxMarks: subMax,
        order: subs.size + 1
      });
    } else if (subs.get(code).maxMarks !== subMax) {
      errors.push(`Row ${line}: ${code} has two different maximum marks`);
    }
    const scoring = SCORING_MAP[clean(r['Scoring type']).toLowerCase()];
    if (!scoring) errors.push(`Row ${line}: unknown scoring type "${clean(r['Scoring type'])}"`);

    rubricItems.push({
      criterionCode: code,
      part: clean(r['Part']) || '-',
      description: clean(r['What is assessed']),
      marks: partMarks,
      scoringType: scoring || 'EVIDENCE',
      evidenceFiles: list(r['Evidence file(s)']),
      ownerRole: clean(r['Owner role']),
      timing: clean(r['When collected'])
    });
  });

  // Totals must match the official marks.
  for (const s of subs.values()) {
    const sum = rubricItems.filter((x) => x.criterionCode === s.code).reduce((a, x) => a + x.marks, 0);
    if (sum !== s.maxMarks) errors.push(`${s.code}: parts add up to ${sum}, but the maximum is ${s.maxMarks}`);
  }
  for (const c of criteria.values()) {
    const sum = [...subs.values()].filter((s) => s.parentCode === c.code).reduce((a, s) => a + s.maxMarks, 0);
    if (sum !== c.maxMarks) errors.push(`${c.code}: sub-criteria add up to ${sum}, but the maximum is ${c.maxMarks}`);
  }
  const total = [...criteria.values()].reduce((a, c) => a + c.maxMarks, 0);

  return { criteria: [...criteria.values(), ...subs.values()], rubricItems, total, errors };
}

export function parseTaskSheet(rows) {
  const errors = [];
  const templates = [];
  rows.forEach((r, i) => {
    const line = i + 2;
    const code = clean(r['Template ID']);
    if (!code) return;
    const trigger = TRIGGER_MAP[clean(r['Trigger']).toLowerCase()];
    const repeat = REPEAT_MAP[clean(r['Repeat']).toLowerCase()];
    if (!trigger) errors.push(`Row ${line}: unknown trigger "${clean(r['Trigger'])}"`);
    if (!repeat) errors.push(`Row ${line}: unknown repeat "${clean(r['Repeat'])}"`);
    const reminderDays = list(r['Reminder days before']).map(Number).filter((n) => Number.isFinite(n));
    templates.push({
      code,
      title: clean(r['Task']),
      trigger: trigger || 'EVENT',
      offsetDays: num(r['Offset (days)']) ?? 0,
      repeat: repeat || 'SEMESTER',
      ownerRole: clean(r['Owner role']),
      criterionCodes: list(r['Criterion']),
      evidenceFiles: list(r['Evidence file']),
      reminderDays: reminderDays.length ? reminderDays : [7, 2, 0],
      escalateAfterDays: num(r['Escalate to HoD after (days overdue)']) ?? 3
    });
  });
  return { templates, errors };
}

export function parseEvidenceSheet(rows) {
  return rows
    .filter((r) => clean(r['File no.']))
    .map((r) => ({
      fileNo: clean(r['File no.']),
      level: clean(r['Level']).toLowerCase() === 'institute' ? 'INSTITUTE' : 'PROGRAMME',
      name: clean(r['Name of the file']),
      criteriaFed: clean(r['Criteria fed'])
    }));
}
