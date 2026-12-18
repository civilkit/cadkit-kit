#!/usr/bin/env node
// Source-size budget: a component or module that keeps growing is a god file nobody can review.
//   - A non-test .ts/.tsx source file may be at most `maxLines` lines.
//   - Files named in `budget` (tools/size_budget.json) are existing debt: they may not exceed their pinned count,
//     and the pins only ratchet down: a commit may not raise a pin, drop a pin while its file exists, or add a
//     new debt entry (compareBudgets). When one shrinks, lower its budget in the same commit (the check prints the new number).
//   - Tests, declarations, fixtures and locale catalogues are not measured.
//   node tools/size_check.mjs                 check the working tree (used by the test suite)
//   node tools/size_check.mjs --staged        check staged files and the budget pins against HEAD (pre-commit hook)
//   node tools/size_check.mjs --ratchet <ref> check the working-tree budget pins against <ref> (e.g. ci/main)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOTS = ['apps/cad/src', 'packages', 'tools'];
const EXCLUDE = [/\.test\.tsx?$/, /\.d\.[cm]?ts$/, /\.fixture\.ts$/, /\/locales\//, /\/node_modules\//, /\/dist/];

/** Files the budget rule measures, under `root`. */
export function sourceFiles(root = repo) {
  const out = [];
  const walk = (dir) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (!/^(node_modules|dist.*|\.git)$/.test(e.name)) walk(p); }
      else if (/\.tsx?$/.test(e.name)) out.push(path.relative(root, p).replace(/\\/g, '/'));
    }
  };
  for (const r of ROOTS) walk(path.join(root, r));
  return out.filter((f) => !EXCLUDE.some((re) => re.test(f)));
}

export function loadBudget(root = repo) {
  const file = path.join(root, 'tools/size_budget.json');
  if (!fs.existsSync(file)) return { maxLines: 1500, budget: {} };
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** Check the given relative file list (default: every measured file). Returns { violations, notes }. */
export function check(root = repo, files = null) {
  const { maxLines, budget } = loadBudget(root);
  const list = files ? files.filter((f) => /\.tsx?$/.test(f) && ROOTS.some((r) => f.startsWith(r + '/')) && !EXCLUDE.some((re) => re.test(f))) : sourceFiles(root);   // a staged .json or .html is not a source file
  const violations = [];
  const notes = [];
  for (const rel of list) {
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) continue;
    const lines = fs.readFileSync(abs, 'utf8').split('\n').length - (fs.readFileSync(abs, 'utf8').endsWith('\n') ? 1 : 0);
    const cap = Object.prototype.hasOwnProperty.call(budget, rel) ? budget[rel] : maxLines;
    if (lines > cap) violations.push(`${rel}: ${lines} lines, over its budget of ${cap}${budget[rel] ? '' : ` (maxLines ${maxLines}); split it, or add a budget entry only for existing debt`}`);
    else if (budget[rel] && lines < budget[rel] - 20) notes.push(`${rel}: ${lines} lines, budget is ${budget[rel]}: lower it to ${lines} to keep the ratchet`);
  }
  return { violations, notes };
}

/** Budget-file rules from `base` to `cur`: maxLines may not rise, no new debt entries may be added, and a pin
 *  may not be raised or dropped while its file exists. `fileExists(rel)` decides the dropped-pin case.
 *  Returns the violations (empty when the change only lowers pins or leaves them alone). */
export function compareBudgets(base, cur, fileExists = () => true) {
  const violations = [];
  const b = base.budget ?? {};
  const c = cur.budget ?? {};
  const baseMax = base.maxLines ?? 1500;
  const curMax = cur.maxLines ?? 1500;
  if (curMax > baseMax) violations.push(`tools/size_budget.json: maxLines raised ${baseMax} -> ${curMax} - split the file instead`);
  for (const [f, cap] of Object.entries(c)) {
    if (!Object.prototype.hasOwnProperty.call(b, f)) violations.push(`${f}: new budget entry (${cap}) - a file over ${curMax} lines is split, not budgeted`);
    else if (cap > b[f]) violations.push(`${f}: budget raised ${b[f]} -> ${cap} - pins may only go down`);
  }
  for (const [f, cap] of Object.entries(b)) {
    if (!Object.prototype.hasOwnProperty.call(c, f) && fileExists(f)) violations.push(`${f}: budget pin (${cap}) dropped while the file exists - keep the pin or split the file`);
  }
  return violations;
}

function stagedFiles(root) {
  const r = spawnSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACM'], { cwd: root, encoding: 'utf8' });
  if (r.status !== 0) return [];
  return r.stdout.split('\n').map((s) => s.trim()).filter(Boolean);
}

/** The file at `spec` (e.g. HEAD:tools/size_budget.json or :tools/size_budget.json), or null when git cannot show it. */
function gitShow(root, spec) {
  const r = spawnSync('git', ['show', spec], { cwd: root, encoding: 'utf8' });
  if (r.status !== 0) return null;
  try { return JSON.parse(r.stdout); } catch { return null; }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const staged = process.argv.includes('--staged');
  const ri = process.argv.indexOf('--ratchet');
  const ref = ri >= 0 ? process.argv[ri + 1] : null;
  if (ri >= 0 && (!ref || ref.startsWith('--'))) { console.error('size check: --ratchet needs a base ref'); process.exit(64); }
  let violations = [];
  let notes = [];
  if (ri >= 0) {
    const base = gitShow(repo, `${ref}:tools/size_budget.json`);
    if (!base) { console.log(`size check: no tools/size_budget.json at ${ref}; ratchet skipped`); process.exit(0); }
    violations = compareBudgets(base, loadBudget(repo), (f) => fs.existsSync(path.join(repo, f)));
    if (violations.length) { console.error('size check FAILED:\n  ' + violations.join('\n  ')); process.exit(1); }
    console.log(`size check passed (budget pins not raised over ${ref})`);
  } else {
    ({ violations, notes } = check(repo, staged ? stagedFiles(repo) : null));
    if (staged) {
      // pins only ratchet down: the budget being committed (index) may not raise, add or drop a pin against HEAD
      const base = gitShow(repo, 'HEAD:tools/size_budget.json');
      const cur = gitShow(repo, ':tools/size_budget.json');
      if (base && cur) violations = violations.concat(compareBudgets(base, cur, (f) => fs.existsSync(path.join(repo, f))));
    }
    for (const n of notes) console.log('size: ' + n);
    if (violations.length) { console.error('size check FAILED:\n  ' + violations.join('\n  ')); process.exit(1); }
    console.log(`size check passed (${staged ? 'staged files' : 'working tree'})`);
  }
}
