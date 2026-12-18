// Tools-and-weights trees (JavaScript copy of app/lib/ToolTree.php and normalize_template() in Migrate.php).
// Shape: root -> [Direct group (role direct), Indirect group (role indirect)] -> groups and tools.
// A tool (leaf) has key, label, weight, input, optional multiple/split, and min (how many are required).
//
// The edit form keeps the PHP shape, so the rules stay identical:
//   { w: { path: weight }, l: { path: label }, min: { path: n }, del: { path: 1 },
//     new: { path: { label, weight, input, multiple, min } } }   where path is "r", "r.0", "r.0.2" ...

import { xround, ptrim, toFloat } from './php.js';

export const INPUT_TYPES = {
  items: 'Question / rubric marks',
  university_grade: 'University grade (theory)',
  university_mark: 'End-semester mark (lab)',
  survey: 'Rating survey (1–5 per CO)',
  attendance: 'Attendance (counts for every CO)'
};
/** Tool types allowed under each group. */
export const ROLE_INPUTS = { direct: ['items', 'university_grade', 'university_mark', 'attendance'], indirect: ['survey'] };

const isLeaf = (n) => !n.children || n.children.length === 0;
const clone = (x) => JSON.parse(JSON.stringify(x));
const mbSub = (s, n) => [...String(s)].slice(0, n).join('');
const toInt = (v) => { const n = Math.trunc(toFloat(v)); return Number.isFinite(n) ? n : 0; };
/** PHP empty(): null, undefined, '', '0', 0, false, [] and {} are empty. */
const empty = (v) => v === null || v === undefined || v === '' || v === '0' || v === 0 || v === false || (Array.isArray(v) && v.length === 0) || (typeof v === 'object' && v !== null && !Array.isArray(v) && Object.keys(v).length === 0);
const isset = (v) => v !== null && v !== undefined;

/** Walk the tree; fn(node, path, role) is called for every node (node may be changed in place). */
export function treeWalk(node, fn, path = 'r', role = null) {
  const r = node.role ?? role;
  fn(node, path, r);
  if (node.children && node.children.length) node.children.forEach((ch, i) => treeWalk(ch, fn, `${path}.${i}`, r));
}

export function treeKeys(node) {
  let k = node.key !== undefined ? [node.key] : [];
  for (const ch of node.children || []) k = k.concat(treeKeys(ch));
  return k;
}

/** { key: leaf } of a tree. */
export function leavesByKey(node) {
  const out = {};
  treeWalk(node, (n) => { if (isLeaf(n) && n.key !== undefined) out[n.key] = n; });
  return out;
}

/** All leaves with the labels of the groups above them (template_leaves in Assessments.php). */
export function templateLeaves(node, path = []) {
  if (isLeaf(node)) return [{ ...node, path }];
  return node.children.flatMap((ch) => templateLeaves(ch, [...path, node.label]));
}

export function slug(s) {
  const t = String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return t || 'tool';
}

/**
 * Apply an edit form to a tree. Returns { tree, errors }.
 * opts.base: the category template whose tools may not be removed and whose minimums are the floor (course mode)
 * opts.used: keys of tools that already have assessments or data (cannot be removed)
 */
export function applyToolEdits(treeIn, post, opts = {}) {
  let tree = clone(treeIn);
  const base = opts.base ? leavesByKey(opts.base) : {};
  const used = opts.used || [];
  const W = post.w || {}; const L = post.l || {}; const M = post.min || {};
  const D = post.del || {}; const N = post.new || {};
  const G = post.grp || {}; const MV = post.mv || {};
  const errors = [];
  const baseGroups = new Set();
  if (opts.base) treeWalk(opts.base, (n) => { if (!isLeaf(n)) baseGroups.add(String(n.label).toLowerCase()); });

  treeWalk(tree, (n, p) => {
    if (isset(W[p]) && p !== 'r') n.weight = xround(Math.max(0, toFloat(W[p])), 4);
    if (isset(L[p]) && ptrim(L[p]) !== '') n.label = mbSub(ptrim(L[p]), 80);
    if (isset(M[p]) && isLeaf(n) && (n.input ?? 'items') === 'items') {
      let min = Math.max(0, Math.min(10, toInt(M[p])));
      const floor = toInt(base[n.key ?? '']?.min ?? 0);
      if (min < floor) { errors.push(`${n.label}: the category requires at least ${floor}; this cannot be lowered for one course.`); min = floor; }
      if (min > 1 && empty(n.multiple)) min = 1;
      n.min = min;
    }
  });

  // the nodes as they are now, by path: moves and new groups refer to these paths
  const groupAt = {}; const leafAt = {}; const roleAt = {};
  treeWalk(tree, (n, p, role) => { roleAt[p] = role; if (isLeaf(n)) leafAt[p] = n; else groupAt[p] = n; });

  const keys = treeKeys(tree);
  const newLeaf = (nw, r) => {
    const allowed = ROLE_INPUTS[r] ?? Object.keys(INPUT_TYPES);
    const type = allowed.includes(nw.input ?? '') ? nw.input : allowed[0];
    let key = slug(nw.label); const b = key; let k = 2;
    while (keys.includes(key)) { key = `${b}_${k}`; k += 1; }
    keys.push(key);
    const leaf = { key, label: mbSub(ptrim(nw.label), 80), weight: xround(Math.max(0, toFloat(nw.weight ?? 0)), 4), input: type };
    if (!empty(nw.multiple) && type === 'items') leaf.multiple = true;
    if (type === 'items') leaf.min = Math.max(0, Math.min(leaf.multiple ? 10 : 1, toInt(nw.min ?? 1)));
    return leaf;
  };
  const rebuild = (n, p, role) => {
    const r = n.role ?? role;
    if (isLeaf(n)) return n;
    const kept = [];
    n.children.forEach((ch, i) => {
      if (!empty(D[`${p}.${i}`]) && isLeaf(ch)) { // only tools (leaves) can be removed
        const k = ch.key ?? '';
        if (base[k] !== undefined) errors.push(`${ch.label} comes from the course category and cannot be removed. Set its weight instead.`);
        else if (used.includes(k)) errors.push(`${ch.label} already has assessments or data. Delete those first.`);
        else return;
      }
      kept.push(rebuild(ch, `${p}.${i}`, r));
    });
    const nw = N[p];
    if (!empty(nw) && ptrim(nw.label ?? '') !== '' && p !== 'r') kept.push(newLeaf(nw, r));
    n.children = kept;
    return n;
  };
  tree = rebuild(tree, 'r', null);

  // new groups (e.g. "Theory part" and "Project part" inside Internal): one per group per save, with a first new tool
  // or with tools moved into it below
  const newGroups = {};
  for (const [p, g] of Object.entries(G)) {
    if (empty(g) || ptrim(g.label ?? '') === '' || p === 'r' || !groupAt[p]) continue;
    const grp = { label: mbSub(ptrim(g.label), 80), weight: xround(Math.max(0, toFloat(g.weight ?? 0)), 4), children: [] };
    if (!empty(g.tool) && ptrim(g.tool.label ?? '') !== '') grp.children.push(newLeaf({ weight: 1, ...g.tool }, roleAt[p]));
    groupAt[p].children.push(grp);
    newGroups[p] = grp;
  }
  // moves: a tool keeps its key (and so its assessments and marks) in its new group
  const parentOf = (target) => { let found = null; treeWalk(tree, (n) => { if ((n.children || []).includes(target)) found = n; }); return found; };
  for (const [lp, to] of Object.entries(MV)) {
    const leaf = leafAt[lp];
    if (!leaf || empty(to)) continue;
    const from = parentOf(leaf);
    if (!from) continue;                                                   // removed above
    const target = String(to).startsWith('new:') ? newGroups[String(to).slice(4)] : groupAt[to];
    if (!target || target === from) continue;
    const tRole = String(to).startsWith('new:') ? roleAt[String(to).slice(4)] : roleAt[to];
    if ((tRole ?? null) !== (roleAt[lp] ?? null)) { errors.push(`${leaf.label} cannot move between Direct and Indirect.`); continue; }
    from.children.splice(from.children.indexOf(leaf), 1);
    target.children.push(leaf);
  }
  // groups the course added can be removed once they have no tools
  for (const [p, flag] of Object.entries(D)) {
    const g = groupAt[p];
    if (empty(flag) || !g || p === 'r' || p.split('.').length < 3) continue;
    if (baseGroups.has(String(g.label).toLowerCase())) { errors.push(`The group "${g.label}" comes from the course category and cannot be removed.`); continue; }
    if ((g.children || []).length) { errors.push(`Move the tools of "${g.label}" to another group before removing it.`); continue; }
    const up = parentOf(g);
    if (up) up.children.splice(up.children.indexOf(g), 1);
  }

  treeWalk(tree, (n) => {
    if (n.children === undefined) return;
    if (!n.children.length) { errors.push(`The group "${n.label}" has no tools left.`); return; }
    const sum = n.children.reduce((a, c) => a + toFloat(c.weight ?? 0), 0);
    if (Math.abs(sum - 1) > 0.0001) errors.push(`Weights under "${n.label}" add up to ${xround(sum, 4)}, not 1.`);
  });
  return { tree, errors: [...new Set(errors)] };
}

/**
 * Bring a template to the shape root -> [Direct group, Indirect group] and add the minimum counts
 * (normalize_template in Migrate.php). A survey leaf directly under the root moves into the Indirect group.
 */
export function normalizeTemplate(t, catCode = '') {
  const kids = t.children || [];
  let direct = null; let indirect = null;
  for (const k of kids) {
    if ((k.role ?? '') === 'direct') direct = clone(k);
    else if ((k.role ?? '') === 'indirect') indirect = clone(k);
  }
  if (!direct) {
    const ind = []; const dir = [];
    for (const k of kids) (isLeaf(k) && (k.input ?? '') === 'survey' ? ind : dir).push(clone(k));
    direct = dir.length === 1 && !isLeaf(dir[0]) ? dir[0] : { label: 'Direct', weight: 0.8, children: dir };
    direct.label = 'Direct'; direct.role = 'direct';
    const iw = ind.reduce((a, k) => a + toFloat(k.weight), 0) || 0.2;
    indirect = {
      label: 'Indirect', role: 'indirect', weight: xround(iw, 4),
      children: ind.length
        ? ind.map((k) => ({ ...k, weight: xround(toFloat(k.weight) / iw, 4) }))
        : [{ key: 'survey', label: 'Course exit survey', weight: 0.2, input: 'survey' }]
    };
  }
  const mark = (n) => {
    if (!isLeaf(n)) return { ...n, children: n.children.map(mark) };
    if ((n.input ?? 'items') === 'items' && n.min === undefined) {
      return { ...n, min: catCode === 'THEORY' && (n.key ?? '') === 'assignment' ? 2 : 1 };
    }
    return n;
  };
  return { label: t.label ?? 'CO attainment', children: [mark(direct), mark(indirect)] };
}
