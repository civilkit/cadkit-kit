// Third-party check: what we depend on (npm, Cargo, pinned binaries), the newest stable version of each, and the known problems.
//   node tools/third_party_check.mjs             print the table (exit 0 always; network failures become '?' rows)
//   node tools/third_party_check.mjs --json      the same as JSON
//   node tools/third_party_check.mjs --bump [--dry]     a branch with the patch and minor npm updates (caret/tilde ranges only), never pushed
// Never touched by --bump: majors (in 0.x a minor step counts as major), exact-pinned things (the wasm tooling), the vendored binaries
// in tools/third_party.pins.json, and anything whose new licence is not on tools/third_party.allow.json.
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bumpable, cargoDeps, cargoLockVersions, lockVersions, makeRow, newestStable, npmDeps, rangeKind, table, walkFiles } from './third_party/core.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (k) => args.includes(k);
const UA = 'third-party-check';
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const git = (...a) => spawnSync('git', a, { cwd: ROOT, encoding: 'utf8' });
const cache = new Map();
// the tracked files; a work tree that is not a git checkout (the build machine's scratch copy) is walked instead
const listFiles = () => { const r = git('ls-files'); const l = r.status === 0 ? r.stdout.split('\n').filter(Boolean) : []; return l.length ? l : walkFiles(ROOT, fs); };

async function getJson(url) {
  if (cache.has(url)) return cache.get(url);
  const p = (async () => {
    const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json', ...(process.env.GITHUB_TOKEN && url.includes('api.github.com') ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  })();
  cache.set(url, p);
  return p;
}

const lookups = {
  async npm(name) {
    const d = await getJson(`https://registry.npmjs.org/${name.replace('/', '%2F')}`);
    const versions = Object.entries(d.versions ?? {}).map(([num, v]) => ({ num, deprecated: v.deprecated }));
    const latest = newestStable(versions.filter((v) => !v.deprecated)) ?? d['dist-tags']?.latest;
    const lv = d.versions?.[latest] ?? {};
    return { latest, licence: typeof lv.license === 'string' ? lv.license : lv.license?.type, deprecated: lv.deprecated, all: d.versions };
  },
  async crate(name) {
    const d = await getJson(`https://crates.io/api/v1/crates/${name}`);
    const versions = (d.versions ?? []).map((v) => ({ num: v.num, yanked: v.yanked, license: v.license }));
    const latest = newestStable(versions) ?? d.crate?.max_stable_version;
    return { latest, licence: versions.find((v) => v.num === latest)?.license, yankedSet: new Set(versions.filter((v) => v.yanked).map((v) => v.num)) };
  },
  async release(repo) {
    const d = await getJson(`https://api.github.com/repos/${repo}/releases/latest`);   // never a prerelease or draft
    return { latest: String(d.tag_name ?? '').replace(/^v/, '') };
  },
  async commit(repo, ours) {
    const d = await getJson(`https://api.github.com/repos/${repo}/commits/HEAD`);
    return { latest: d.sha.slice(0, 10), commitGap: d.sha === ours || d.sha.startsWith(ours) ? 'none' : 'newer' };
  },
};

const safe = async (f) => { try { return await f(); } catch (e) { return { error: String(e?.message ?? e).slice(0, 60) }; } };

export async function collect() {
  const allow = JSON.parse(read('tools/third_party.allow.json')).allow;
  const files = listFiles();
  const lock = existsSync(join(ROOT, 'package-lock.json')) ? lockVersions(read('package-lock.json')) : new Map();
  const jobs = [], seen = new Set();
  for (const f of files.filter((x) => /(^|\/)package\.json$/.test(x))) {
    for (const d of npmDeps(read(f))) {
      const key = `npm:${f}:${d.name}`;
      if (seen.has(key)) continue; seen.add(key);
      const l = lock.get(d.name);
      const noLock = !l;
      jobs.push((async () => {
        const info = await safe(() => lookups.npm(d.name));
        const ours = l?.version ?? d.range.replace(/^[\^~]/, '');
        if (!info.error && info.all?.[ours]?.deprecated) info.deprecated = info.all[ours].deprecated;
        const row = makeRow({ name: d.name, kind: 'npm', ours, ourLicence: l?.license, range: d.range, info, allow });
        row.file = f; row.section = d.section; row.exact = rangeKind(d.range) === 'exact';
        row.note = [row.note, row.exact ? 'pinned exactly' : '', noLock ? 'no lock file entry: version read from the package.json range' : ''].filter(Boolean).join('; ');
        return row;
      })());
    }
  }
  for (const f of files.filter((x) => /(^|\/)Cargo\.toml$/.test(x))) {
    const lockFile = f.replace(/Cargo\.toml$/, 'Cargo.lock');
    const locked = existsSync(join(ROOT, lockFile)) ? cargoLockVersions(read(lockFile)) : new Map();
    for (const d of cargoDeps(read(f))) {
      jobs.push((async () => {
        const info = await safe(() => lookups.crate(d.name));
        const noLock = !d.exact && !locked.has(d.name);
        const ours = d.exact ? d.range.replace(/^=/, '') : (locked.get(d.name) ?? d.range.replace(/^[=^~]+/, ''));
        if (!info.error && info.yankedSet?.has(ours)) info.yanked = true;
        const row = makeRow({ name: d.name, kind: 'cargo', ours, range: d.range, info, bump: false, allow });
        row.file = f; row.note = [row.note, d.exact ? 'pinned exactly' : '', noLock ? 'no Cargo.lock entry: version read from Cargo.toml' : ''].filter(Boolean).join('; ');
        return row;
      })());
    }
  }
  for (const p of JSON.parse(read('tools/third_party.pins.json')).pins) {
    jobs.push((async () => {
      const info = await safe(() => (p.kind === 'github-commit' ? lookups.commit(p.repo, p.ours) : lookups.release(p.repo)));
      const row = makeRow({ name: p.name, kind: 'pin', ours: p.ours ? p.ours.slice(0, 10) : 'by hand', ourLicence: p.licence, bump: false, info, allow });
      row.note = ['vendored: update by hand', row.note].filter(Boolean).join('; ');
      return row;
    })());
  }
  const rows = (await Promise.all(jobs)).sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
  return { rows, allow };
}

/** Known vulnerabilities: npm audit always, cargo audit when installed. Returns warning lines; never throws. */
export function audits() {
  const out = [];
  const run = (cmd, a, cwd) => spawnSync(cmd, a, { cwd, encoding: 'utf8', timeout: 90000, maxBuffer: 64 * 1024 * 1024 });
  try {
    const r = run('npm', ['audit', '--json'], ROOT);
    const v = JSON.parse(r.stdout || '{}').metadata?.vulnerabilities;
    if (!v) out.push('npm audit: no result (offline?)');
    else if (v.total) out.push(`npm audit: ${v.total} known vulnerabilities (critical ${v.critical}, high ${v.high}, moderate ${v.moderate}, low ${v.low})`);
    else out.push('npm audit: none known');
  } catch { out.push('npm audit: could not run'); }
  if (run('cargo', ['audit', '--version'], ROOT).status === 0) {
    for (const lock of listFiles().filter((f) => /(^|\/)Cargo\.lock$/.test(f))) {
      try {
        const r = run('cargo', ['audit', '--json', '-f', join(ROOT, lock)], ROOT);
        const j = JSON.parse(r.stdout || '{}');
        const n = j.vulnerabilities?.count;
        out.push(n == null ? `cargo audit ${lock}: no result` : n ? `cargo audit ${lock}: ${n} known vulnerabilities (${(j.vulnerabilities.list ?? []).map((x) => x.advisory?.id).join(', ')})` : `cargo audit ${lock}: none known`);
      } catch { out.push(`cargo audit ${lock}: could not run`); }
    }
  } else out.push('cargo audit: not installed (skipped)');
  return out;
}

function bump(rows) {
  const todo = rows.filter(bumpable);
  if (!todo.length) { console.log('\nbump: nothing to change (no patch or minor update on a caret/tilde npm range with an allowed licence)'); return; }
  if (flag('--dry')) { console.log('\nbump (dry run): would change\n' + todo.map((r) => `  ${r.file}: ${r.name} ${r.range} -> ${r.range[0]}${r.latest}`).join('\n')); return; }
  if (git('status', '--porcelain').stdout.trim()) { console.log('\nbump: the working tree has changes; commit or stash them first'); return; }
  const branch = `third-party-bump-${new Date().toLocaleDateString('sv').replace(/-/g, '')}`;
  if (git('switch', '-c', branch).status !== 0) { console.log(`bump: cannot create branch ${branch} (exists?)`); return; }
  const byFile = new Map();
  for (const r of todo) byFile.set(r.file, [...(byFile.get(r.file) ?? []), r]);
  for (const [f, rs] of byFile) {
    const p = JSON.parse(read(f));
    for (const r of rs) p[r.section][r.name] = r.range[0] + r.latest;
    writeFileSync(join(ROOT, f), JSON.stringify(p, null, 2) + '\n');
  }
  const ins = spawnSync('npm', ['install', '--package-lock-only', '--ignore-scripts'], { cwd: ROOT, encoding: 'utf8' });
  if (ins.status !== 0) { console.log(`bump: npm install failed, branch ${branch} left with the manifest edits only:\n${ins.stderr.slice(0, 400)}`); return; }
  const msg = `Update ${todo.length} npm package${todo.length > 1 ? 's' : ''} (patch and minor)\n\n${todo.map((r) => `${r.name} ${r.ours} -> ${r.latest} (${r.gap})`).join('\n')}`;
  git('add', '-A', 'package.json', 'package-lock.json', ...byFile.keys());
  git('commit', '-q', '-m', msg);
  console.log(`\nbump: branch ${branch}, head ${git('rev-parse', '--short', 'HEAD').stdout.trim()}, ${todo.length} packages. Not pushed: run the tiers, merge only on green.`);
  console.log(todo.map((r) => `  ${r.name} ${r.ours} -> ${r.latest} (${r.gap})`).join('\n'));
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const { rows } = await collect();
  const warn = rows.flatMap((r) => r.warnings.map((w) => `${r.name}: ${w}`));
  const aud = flag('--no-audit') ? [] : audits();
  if (flag('--json')) console.log(JSON.stringify({ rows, audits: aud }, null, 1));
  else {
    console.log(table(rows));
    const behind = rows.filter((r) => ['patch', 'minor', 'major'].includes(r.gap));
    console.log(`\n${rows.length} dependencies, ${behind.length} behind (${['major', 'minor', 'patch'].map((g) => `${behind.filter((r) => r.gap === g).length} ${g}`).join(', ')}), ${rows.filter((r) => r.latest === '?').length} not looked up`);
    for (const w of warn) console.log(`WARNING ${w}`);
    for (const a of aud) console.log(a.includes('none known') ? a : `WARNING ${a}`);
  }
  if (flag('--bump')) bump(rows);
  process.exit(0);
}
