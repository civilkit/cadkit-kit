// The panel standard (bare native buttons are the clearest sign of an unfinished panel): every <button> in the app's and the UI
// package's components carries a class (btn, fedit-*, a component's own) or a spread of props. Files that still have bare ones are
// listed in panelStandard.baseline.json with their count; a count may go down, never up, and a new file starts at zero.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import baseline from './panelStandard.baseline.json';

const ROOT = process.cwd();
const DIRS = ['apps/cad/src', 'packages/ui/src'];

function files(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'node_modules') files(p, out); } else if (e.name.endsWith('.tsx') && !e.name.endsWith('.test.tsx')) out.push(p);
  }
  return out;
}

/** The number of <button ...> tags in a source with no class and no {...spread}. */
export function bareButtons(src: string): number {
  let n = 0;
  for (const m of src.matchAll(/<button\b((?:[^>{]|\{(?:[^{}]|\{[^{}]*\})*\})*)>/g)) {
    const attrs = m[1] ?? '';
    if (!/\bclass(Name)?=/.test(attrs) && !/\{\s*\.\.\./.test(attrs)) n++;
  }
  return n;
}

describe('panel standard', () => {
  it('finds a bare button and skips classed or spread ones', () => {
    expect(bareButtons('<button type="button" onClick={() => go({ a: 1 })}>X</button>')).toBe(1);
    expect(bareButtons('<button type="button" class="btn" onClick={() => go({ a: 1 })}>X</button>')).toBe(0);
    expect(bareButtons('<button {...rest}>X</button>')).toBe(0);
    expect(bareButtons('<button type="button" onClick={() => x > 1 && go()} class={c}>X</button>')).toBe(0);
  });

  it('no component has more bare <button>s than its baseline', () => {
    const base = baseline as Record<string, number>;
    const worse: string[] = [], better: string[] = [];
    for (const dir of DIRS) {
      for (const f of files(join(ROOT, dir))) {
        const rel = relative(ROOT, f);
        const n = bareButtons(readFileSync(f, 'utf8'));
        const allowed = base[rel] ?? 0;
        if (n > allowed) worse.push(`${rel}: ${n} bare <button> (allowed ${allowed}); use Button / class="btn" (see the panel standard)`);
        else if (n < allowed) better.push(`${rel}: ${allowed} -> ${n}`);
      }
    }
    expect(worse, worse.join('\n')).toEqual([]);
    // a cleaned file must lower its baseline, so it cannot slip back
    expect(better, 'lower these counts in panelStandard.baseline.json:\n' + better.join('\n')).toEqual([]);
  });
});
