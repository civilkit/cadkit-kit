import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { lateBound } from './lateBound';

describe('functions the shell hands over after a hook has run', () => {
  it('are looked up when called: one taken on the first render works once it has arrived ("ft is not a function" on an instant Restore)', () => {
    const late: { restore?: (name: string) => string } = {};
    const restore = lateBound(late, 'restore');   // taken before the shell has filled it in
    late.restore = (n) => 'restored ' + n;
    expect(restore('Part1')).toBe('restored Part1');
    late.restore = (n) => 'newer ' + n;
    expect(restore('Part1')).toBe('newer Part1');
  });
  it('is how the file actions take every one of them', () => {
    const src = readFileSync(join(process.cwd(), 'apps/cad/src/useFileActions.tsx'), 'utf8');
    expect(src).not.toMatch(/=\s*late\.\w+ as /);
  });
});
