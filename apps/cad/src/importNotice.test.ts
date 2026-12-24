import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = (f: string) => readFileSync(join(process.cwd(), 'apps/cad/src', f), 'utf8');

describe('an import from another program', () => {
  it('a FreeCAD file shows its own notice only: the part is loaded without the generic Opened line', () => {
    const body = /const importFcstdBytes = [\s\S]*?files\.fcstd\.clean/.exec(src('useFileActions.tsx'))?.[0] ?? '';
    expect(body).toContain('await load(JSON.stringify(r.part), { file: null, quiet: true });');
  });
  it('the tablet top bar keeps room for the document name', () => {
    const css = src('app.css');
    expect(css).toMatch(/#app\[data-layout="tablet"\] \.topbar \.doc-name \{[^}]*min-width: 120px/);
    expect(css).toMatch(/#app\[data-layout="tablet"\] \.search-btn \{[^}]*min-width: 44px/);
  });
});
