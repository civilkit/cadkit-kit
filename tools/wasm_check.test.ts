// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error plain module of the release tooling
import { checkWasm, commitOf } from './wasm_check.mjs';

/** the smallest module with the two exports the kernel has for its build id */
function wasmOf(text: string): Uint8Array {
  const bytes = [...new TextEncoder().encode(text)];
  const uleb = (n: number) => { const out: number[] = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; out.push(b); } while (n); return out; };
  const name = (s: string) => [...uleb(s.length), ...new TextEncoder().encode(s)];
  const section = (id: number, body: number[]) => [id, ...uleb(body.length), ...body];
  const fn = (n: number) => { const body = [0, 0x41, ...(n < 64 ? [n] : [(n & 0x7f) | 0x80, n >> 7]), 0x0b]; return [...uleb(body.length), ...body]; };
  return new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0,
    ...section(1, [1, 0x60, 0, 1, 0x7f]), ...section(3, [2, 0, 0]), ...section(5, [1, 0, 1]),
    ...section(7, [3, ...name('memory'), 2, 0, ...name('ck_commit'), 0, 0, ...name('ck_commit_len'), 0, 1]),
    ...section(10, [2, ...fn(8), ...fn(bytes.length)]),
    ...section(11, [1, 0, 0x41, 8, 0x0b, ...uleb(bytes.length), ...bytes])]);
}

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

function kernel() {
  const dir = mkdtempSync(join(tmpdir(), 'wasm-check-')); dirs.push(dir);
  const git = (...a: string[]) => execFileSync('git', ['-C', dir, '-c', 'user.email=t@example.com', '-c', 'user.name=t', ...a]).toString().trim();
  const put = (path: string, text: string) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); };
  const commit = (msg: string) => { git('add', '-A'); git('commit', '-qm', msg); return git('rev-parse', 'HEAD'); };
  git('init', '-q');
  put('Cargo.toml', '[workspace]'); put('crates/ck-a/src/lib.rs', 'one'); put('crates/ck-a/tests/t.rs', 'one'); put('packages/session/src/a.ts', 'one');
  const first = commit('one');
  const wasm = (text: string, folder = 'out') => { const path = join(dir, '..', `${dir.split('/').pop()}-wasm`, folder, 'ck_wasm.wasm'); dirs.push(join(dir, '..', `${dir.split('/').pop()}-wasm`)); mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, wasmOf(text)); return path; };
  return { dir, git, put, commit, first, wasm };
}

describe('a wasm is used only with the kernel sources it was built from', () => {
  it('reads the build id out of the wasm', async () => {
    const k = kernel();
    expect(await commitOf(readFileSync(k.wasm(`ck ${k.first}`)))).toBe(k.first);
  });
  it('takes the wasm of this commit, and of an older one when only tests and packages moved since', async () => {
    const k = kernel(), wasm = k.wasm(`ck ${k.first}`);
    expect(await checkWasm(k.dir, wasm)).toMatchObject({ ok: true, commit: k.first });
    k.put('crates/ck-a/tests/t.rs', 'two'); k.put('packages/session/src/a.ts', 'two'); k.commit('two');
    expect(await checkWasm(k.dir, wasm)).toMatchObject({ ok: true });
  });
  it('refuses it once the sources moved: committed, edited or new files', async () => {
    for (const change of [(k: ReturnType<typeof kernel>) => { k.put('crates/ck-a/src/lib.rs', 'two'); k.commit('two'); },
      (k: ReturnType<typeof kernel>) => k.put('crates/ck-a/src/lib.rs', 'edited'),
      (k: ReturnType<typeof kernel>) => k.put('crates/ck-a/src/new.rs', 'new')]) {
      const k = kernel(), wasm = k.wasm(`ck ${k.first}`);
      change(k);
      const r = await checkWasm(k.dir, wasm);
      expect(r.ok).toBe(false);
      expect(r.why).toMatch(/crates\/ck-a\/src/);
    }
  });
  it('a wasm without a build id is judged by a commit at the end of its folder name, and refused without one', async () => {
    const k = kernel();
    expect(await checkWasm(k.dir, k.wasm('ck unknown', `20270101-000000-${k.first.slice(0, 10)}`))).toMatchObject({ ok: true });
    const r = await checkWasm(k.dir, k.wasm('ck unknown', 'out'));
    expect(r.ok).toBe(false);
    expect(r.why).toMatch(/does not say/);
  });
  it('refuses a commit the checkout does not have, and a file that is no kernel wasm', async () => {
    const k = kernel();
    expect((await checkWasm(k.dir, k.wasm(`ck ${'ab'.repeat(20)}`))).why).toMatch(/does not have/);
    const path = k.wasm('x'); writeFileSync(path, 'not wasm');
    expect((await checkWasm(k.dir, path)).ok).toBe(false);
  });
});
