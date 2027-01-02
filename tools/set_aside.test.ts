// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const SCRIPT = resolve(process.cwd(), 'tools/set_aside.sh');
const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

function copy(files: string[]) {
  const top = mkdtempSync(join(tmpdir(), 'set-aside-')); dirs.push(top);
  for (const f of files) { mkdirSync(dirname(join(top, 'kit', f)), { recursive: true }); writeFileSync(join(top, 'kit', f), f); }
  const run = (keep: string[]) => spawnSync('bash', [SCRIPT, join(top, 'kit'), join(top, 'removed')], { input: keep.map((f) => f + '\n').join('') });
  const left = () => (execFileSync('find', ['.', '-type', 'f'], { cwd: join(top, 'kit') }).toString().trim().split('\n').map((f) => f.slice(2))).sort();
  return { top, run, left };
}

describe('files that are gone from the worktree are moved out of the copy on the box', () => {
  it('moves them aside, keeps the rest and what the box made itself', () => {
    const c = copy(['a.ts', 'src/b.ts', 'src/gone.test.ts', 'src/with space.ts', 'node_modules/x/y.js', 'packages/p/dist/out.js', '.npm-stamp', 'src/distance.ts']);
    expect(c.run(['a.ts', 'src/b.ts', 'src/with space.ts']).status).toBe(0);
    expect(c.left()).toEqual(['.npm-stamp', 'a.ts', 'node_modules/x/y.js', 'packages/p/dist/out.js', 'src/b.ts', 'src/with space.ts']);
    const [run] = readdirSync(join(c.top, 'removed'));
    expect(existsSync(join(c.top, 'removed', run, 'src/gone.test.ts'))).toBe(true);
    expect(existsSync(join(c.top, 'removed', run, 'src/distance.ts'))).toBe(true);
  });
  it('does nothing on an empty list: a failed listing must not empty the copy', () => {
    const c = copy(['a.ts']);
    expect(c.run([]).status).not.toBe(0);
    expect(c.left()).toEqual(['a.ts']);
  });
});
