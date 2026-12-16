// Pure parts of tools/third_party_check.mjs: version maths, the licence rule, reading manifests, formatting. No network here.

const NUM = /^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:[-+].*)?$/;
const isPre = (v) => /^\d+\.\d+\.\d+-/.test(String(v));

export const parts = (v) => { const m = NUM.exec(String(v).replace(/^[\^~=v]+/, '')); return m ? [Number(m[1]), m[2] == null ? null : Number(m[2]), m[3] == null ? null : Number(m[3])] : null; };

/** How far behind: 'none' | 'patch' | 'minor' | 'major' | 'ahead' | '?'. In 0.x a minor step counts as major (it may break). */
export function gap(ours, latest) {
  const a = parts(ours), b = parts(latest);
  if (!a || !b) return '?';
  for (let i = 0; i < 3; i++) if (a[i] != null && a[i] !== b[i]) {
    if (a[i] > b[i]) return 'ahead';
    if (i === 0) return 'major';
    if (i === 1) return a[0] === 0 ? 'major' : 'minor';
    return a[0] === 0 && a[1] === 0 ? 'major' : 'patch';
  }
  return 'none';
}

/** SPDX expression against the allow list: OR passes with either side, AND needs both. Unknown or missing = not allowed. */
export function licenceAllowed(expr, allow) {
  if (!expr || typeof expr !== 'string') return false;
  const set = new Set(allow);
  const eval1 = (s) => {
    s = s.trim().replace(/^\((.*)\)$/, '$1');
    const or = s.split(/\s+OR\s+/i);
    if (or.length > 1) return or.some(eval1);
    const and = s.split(/\s+AND\s+/i);
    if (and.length > 1) return and.every(eval1);
    return set.has(s.replace(/\+$/, '').trim());
  };
  return eval1(expr);
}

/** The range prefix a bump keeps: '^1.2.3' -> '^', '~1.2.3' -> '~', '1.2.3' -> '' (exact: never bumped). */
export const rangeKind = (r) => (/^\^/.test(r) ? 'caret' : /^~/.test(r) ? 'tilde' : /^\d/.test(r) ? 'exact' : 'other');

/** npm dependencies of one package.json text: [{name, range, section}] (workspace and file links skipped). */
export function npmDeps(text) {
  const p = JSON.parse(text), out = [];
  for (const section of ['dependencies', 'devDependencies', 'optionalDependencies'])
    for (const [name, range] of Object.entries(p[section] ?? {})) if (!/^(workspace:|file:|link:|git|https?:)/.test(range)) out.push({ name, range, section });
  return out;
}

/** Crates from a Cargo.toml text: registry crates only (path and git ones skipped). ours is the written requirement without '='. */
export function cargoDeps(text) {
  const out = [];
  let inDeps = false;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('[')) { inDeps = /^\[(.*\.)?(dependencies|build-dependencies|dev-dependencies)\]$/.test(line); continue; }
    if (!inDeps || !line || line.startsWith('#')) continue;
    const m = /^([A-Za-z0-9_-]+)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    const v = m[2].startsWith('{') ? (/version\s*=\s*"([^"]+)"/.exec(m[2]) ?? [])[1] : (/^"([^"]+)"/.exec(m[2]) ?? [])[1];
    if (!v || /\b(path|git)\s*=/.test(m[2])) continue;
    out.push({ name: m[1], range: v, exact: v.startsWith('=') });
  }
  return out;
}

/** Resolved versions from a Cargo.lock text: name -> version (the highest when a crate appears twice). */
export function cargoLockVersions(text) {
  const out = new Map();
  for (const m of text.matchAll(/\[\[package\]\]\nname = "([^"]+)"\nversion = "([^"]+)"/g)) {
    const old = out.get(m[1]);
    if (!old || gap(old, m[2]) !== 'none' && gap(old, m[2]) !== 'ahead') out.set(m[1], m[2]);
  }
  return out;
}

/** Resolved versions from a package-lock.json text: name -> {version, license}. Only the top-level copy of each package. */
export function lockVersions(text) {
  const out = new Map();
  for (const [k, v] of Object.entries(JSON.parse(text).packages ?? {})) {
    const m = /^node_modules\/((?:@[^/]+\/)?[^/]+)$/.exec(k);
    if (m) out.set(m[1], { version: v.version, license: v.license });
  }
  return out;
}

/** Newest stable of a list of versions (never a release candidate or other prerelease), skipping yanked/deprecated ones. */
export function newestStable(versions) {
  let best = null;
  for (const v of versions) {
    if (v.yanked || v.deprecated || isPre(v.num)) continue;
    const p = parts(v.num);
    if (!p) continue;
    if (!best || p[0] - best.p[0] || p[1] - best.p[1] || p[2] - best.p[2]) {
      const d = best ? p[0] - best.p[0] || p[1] - best.p[1] || p[2] - best.p[2] : 1;
      if (d > 0) best = { p, num: v.num };
    }
  }
  return best?.num ?? null;
}

/**
 * One table row from what we know (ours) and what the registry said (info = {latest, licence, yanked, deprecated, error}).
 * warnings are things a person should look at; they never fail anything.
 */
export function makeRow({ name, kind, ours, ourLicence, bump = true, range = null, info, allow }) {
  const warnings = [];
  if (!info || info.error) return { name, kind, ours, latest: '?', gap: '?', licence: ourLicence ?? '?', note: info?.error ? `lookup failed: ${info.error}` : 'lookup failed', warnings, bump, range };
  let g = info.commitGap ?? gap(ours, info.latest);
  const licence = info.licence ?? ourLicence ?? '?';
  if (info.yanked) warnings.push(`${ours} is yanked`);
  if (info.deprecated) warnings.push(`deprecated: ${String(info.deprecated).slice(0, 80)}`);
  if (info.licence && ourLicence && info.licence !== ourLicence) warnings.push(`licence changes ${ourLicence} -> ${info.licence}`);
  const newLicenceBad = info.licence && !licenceAllowed(info.licence, allow);
  if (newLicenceBad) warnings.push(`licence ${info.licence} is not on the allow list`);
  return { name, kind, ours, latest: info.latest, gap: g, licence, warnings, bump, range, licenceBlocked: !!newLicenceBad };
}

/** Which rows --bump may change: caret or tilde npm ranges, patch or minor gap, bump allowed, licence fine. */
export function bumpable(row) {
  return row.kind === 'npm' && row.bump !== false && (row.gap === 'patch' || row.gap === 'minor') && ['caret', 'tilde'].includes(rangeKind(row.range ?? '')) && !row.licenceBlocked;
}

export function table(rows) {
  const head = ['name', 'ours', 'latest', 'gap', 'licence', 'notes'];
  const body = rows.map((r) => [r.name, r.ours ?? '-', r.latest, r.gap, r.licence, [...r.warnings, r.note].filter(Boolean).join('; ')]);
  const w = head.map((h, i) => Math.max(h.length, ...body.map((b) => String(b[i]).length)));
  const fmt = (c) => c.map((x, i) => String(x).padEnd(w[i])).join('  ').trimEnd();
  return [fmt(head), fmt(w.map((n) => '-'.repeat(n))), ...body.map(fmt)].join('\n');
}

const SKIP_DIRS = new Set(['node_modules', '.git', 'target', 'dist', 'dist-pages', 'worktrees', '.trash']);

/** Every manifest and lock file path under root (relative, '/'-separated), skipping build and dependency folders. For a work tree that is not a git checkout. */
export function walkFiles(root, fs, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(rel ? `${root}/${rel}` : root, { withFileTypes: true })) {
    const p = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) out.push(...walkFiles(root, fs, p)); }
    else if (/(^|\/)(package\.json|Cargo\.toml|Cargo\.lock)$/.test(p)) out.push(p);
  }
  return out;
}
