import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain module
import { bumpable, cargoDeps, cargoLockVersions, gap, licenceAllowed, lockVersions, makeRow, newestStable, npmDeps, rangeKind, table, walkFiles } from './third_party/core.mjs';

const allow = ['MIT', 'Apache-2.0', 'BSD-2-Clause'];

describe('third-party check: versions', () => {
  it('measures the gap, and counts a 0.x minor step as major', () => {
    expect(gap('1.2.3', '1.2.3')).toBe('none');
    expect(gap('1.2.3', '1.2.9')).toBe('patch');
    expect(gap('1.2.3', '1.4.0')).toBe('minor');
    expect(gap('1.2.3', '2.0.0')).toBe('major');
    expect(gap('0.187.0', '0.188.0')).toBe('major');
    expect(gap('0.0.3', '0.0.4')).toBe('major');
    expect(gap('0.7.1', '0.7.4')).toBe('patch');
    expect(gap('2', '2.13.1')).toBe('none');
    expect(gap('2.1.0', '2.0.0')).toBe('ahead');
    expect(gap('x', '1.0.0')).toBe('?');
  });
  it('picks the newest stable version and skips prereleases, yanked and deprecated ones', () => {
    const v = (num: string, o = {}) => ({ num, ...o });
    expect(newestStable([v('1.0.0'), v('1.2.0'), v('2.0.0-rc.1'), v('1.10.0'), v('1.11.0', { yanked: true }), v('1.12.0', { deprecated: 'x' })])).toBe('1.10.0');
    expect(newestStable([v('1.0.0-beta.1')])).toBeNull();
  });
});

describe('third-party check: licence rule', () => {
  it('allows listed licences and expressions that need only listed ones', () => {
    expect(licenceAllowed('MIT', allow)).toBe(true);
    expect(licenceAllowed('(MIT OR GPL-3.0)', allow)).toBe(true);
    expect(licenceAllowed('MIT AND Apache-2.0', allow)).toBe(true);
    expect(licenceAllowed('MIT AND GPL-3.0', allow)).toBe(false);
    expect(licenceAllowed('GPL-3.0', allow)).toBe(false);
    expect(licenceAllowed(undefined, allow)).toBe(false);
  });
  it('flags a new licence, a licence change and a yanked version as warnings and blocks a bump', () => {
    const row = makeRow({ name: 'x', kind: 'npm', ours: '1.0.0', ourLicence: 'MIT', range: '^1.0.0', allow, info: { latest: '1.1.0', licence: 'AGPL-3.0', yanked: true } });
    expect(row.warnings.join('|')).toMatch(/yanked/);
    expect(row.warnings.join('|')).toMatch(/licence changes MIT -> AGPL-3.0/);
    expect(row.warnings.join('|')).toMatch(/not on the allow list/);
    expect(bumpable(row)).toBe(false);
  });
  it('a failed lookup is a ? row with a note, not an error', () => {
    const row = makeRow({ name: 'x', kind: 'npm', ours: '1.0.0', range: '^1.0.0', allow, info: { error: 'HTTP 503' } });
    expect(row.latest).toBe('?');
    expect(table([row])).toMatch(/lookup failed: HTTP 503/);
  });
});

describe('third-party check: what --bump may change', () => {
  const row = (o = {}) => makeRow({ name: 'x', kind: 'npm', ours: '1.0.0', ourLicence: 'MIT', range: '^1.0.0', allow, info: { latest: '1.1.0', licence: 'MIT' }, ...o });
  it('takes a minor or patch step on a caret or tilde range', () => {
    expect(bumpable(row())).toBe(true);
    expect(bumpable(row({ range: '~1.0.0', info: { latest: '1.0.4', licence: 'MIT' } }))).toBe(true);
  });
  it('never takes a major, an exact pin, a 0.x minor, a crate or a vendored pin', () => {
    expect(bumpable(row({ info: { latest: '2.0.0', licence: 'MIT' } }))).toBe(false);
    expect(bumpable(row({ range: '1.0.0' }))).toBe(false);
    expect(bumpable(row({ ours: '0.187.0', range: '^0.187.0', info: { latest: '0.188.0', licence: 'MIT' } }))).toBe(false);
    expect(bumpable(row({ kind: 'cargo' }))).toBe(false);
    expect(bumpable(row({ bump: false }))).toBe(false);
  });
  it('knows the range kinds', () => {
    expect([rangeKind('^1.2.3'), rangeKind('~1.2.3'), rangeKind('1.2.3'), rangeKind('>=1')]).toEqual(['caret', 'tilde', 'exact', 'other']);
  });
});

describe('third-party check: manifests', () => {
  it('reads npm dependencies and skips workspace links', () => {
    const t = JSON.stringify({ dependencies: { a: '^1.0.0', w: 'workspace:*' }, devDependencies: { b: '2.0.0', f: 'file:../x' } });
    expect(npmDeps(t).map((d: { name: string }) => d.name)).toEqual(['a', 'b']);
  });
  it('reads registry crates only, with the exact marker', () => {
    const t = '[package]\nname="w"\n[dependencies]\nserde = { version = "1", features = ["derive"] }\nquiddity = { version = "=0.7.2", default-features = false }\nck = { path = "../x" }\nwasm-bindgen = "=0.2.122"\n[profile.release]\nopt-level = "z"\n';
    expect(cargoDeps(t)).toEqual([{ name: 'serde', range: '1', exact: false }, { name: 'quiddity', range: '=0.7.2', exact: true }, { name: 'wasm-bindgen', range: '=0.2.122', exact: true }]);
  });
  it('reads resolved versions from both lock files', () => {
    expect(lockVersions(JSON.stringify({ packages: { '': {}, 'node_modules/a': { version: '1.2.3', license: 'MIT' }, 'node_modules/a/node_modules/b': { version: '9.0.0' } } })).get('a')).toEqual({ version: '1.2.3', license: 'MIT' });
    expect(cargoLockVersions('[[package]]\nname = "serde"\nversion = "1.0.1"\n\n[[package]]\nname = "serde"\nversion = "1.0.3"\n').get('serde')).toBe('1.0.3');
  });
});

describe('third-party check: a work tree without git', () => {
  it('finds the manifests and lock files, and skips dependency and build folders', () => {
    const d = mkdtempSync(join(tmpdir(), 'tp-'));
    for (const f of ['package.json', 'apps/cad/package.json', 'node_modules/x/package.json', 'desktop/src-tauri/Cargo.toml', 'desktop/src-tauri/Cargo.lock', 'tools/q/target/debug/Cargo.toml', 'readme.md']) {
      mkdirSync(join(d, f, '..'), { recursive: true });
      writeFileSync(join(d, f), '');
    }
    expect(walkFiles(d, fs).sort()).toEqual(['apps/cad/package.json', 'desktop/src-tauri/Cargo.lock', 'desktop/src-tauri/Cargo.toml', 'package.json']);
  });
});
