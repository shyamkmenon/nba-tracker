// Calculation rules: reading the admin's form and checking it (same checks as public/admin/rules.php).
import { DEFAULT_RULES, rulesWith } from './attainment.js';
import { ptrim, toFloat } from './php.js';

/**
 * form: { target_pct, levels: [l3, l2, l1], survey_min, grade_other, map_levels: [m0, m1, m2],
 *         ignore_low_mapping, grades: [{ grade, mark }] }
 * current: the rules saved now. Returns { rules, errors }.
 */
export function validateRules(form, current = DEFAULT_RULES) {
  const r = { ...rulesWith(current) };
  r.target_pct = toFloat(form.target_pct);
  r.levels = (form.levels || []).slice(0, 3).map(toFloat);
  while (r.levels.length < 3) r.levels.push(0);
  r.survey_min = toFloat(form.survey_min);
  r.grade_other = toFloat(form.grade_other);
  r.map_levels = (form.map_levels || []).slice(0, 3).map(toFloat);
  while (r.map_levels.length < 3) r.map_levels.push(0);
  r.ignore_low_mapping = Boolean(form.ignore_low_mapping);
  const grades = {};
  for (const g of form.grades || []) {
    const name = ptrim(String(g.grade ?? '')).toUpperCase();
    const mark = ptrim(String(g.mark ?? ''));
    if (name !== '' && mark !== '') grades[name] = toFloat(mark);
  }
  r.grade_marks = grades;

  const errors = [];
  if (r.target_pct <= 0 || r.target_pct > 100) errors.push('Target % must be between 1 and 100.');
  const [l3, l2, l1] = r.levels;
  if (!(l3 > l2 && l2 > l1 && l1 >= 0)) errors.push('Level limits must go down: level 3 > level 2 > level 1.');
  if (r.survey_min < 1 || r.survey_min > 5) errors.push('Survey cut-off must be 1 to 5.');
  if (!Object.keys(grades).length) errors.push('Enter at least one grade.');
  const [m0, m1, m2] = r.map_levels;
  if (!(m0 < m1 && m1 < m2 && m2 < 100)) errors.push('Mapping limits must go up: blank-limit < value-1 limit < value-2 limit < 100.');
  return { rules: r, errors };
}
