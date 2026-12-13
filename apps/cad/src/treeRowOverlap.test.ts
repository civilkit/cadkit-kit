import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Guard for the overlap class "a row's name runs underneath its own action icons". jsdom has no layout, so this reads the stylesheet:
// the rules that keep siblings apart in a feature-tree row must stay. A real-browser check of the same rows is in the release checklist.
const css = readFileSync(join(process.cwd(), 'apps/cad/src/app.css'), 'utf8');
const rules = [...css.matchAll(/(^|\n)([^{}\n@][^{}]*)\{([^}]*)\}/g)].map((m) => ({ sel: m[2].trim(), body: m[3] }));
const last = (test: (s: string) => boolean) => rules.filter((r) => test(r.sel)).at(-1);

describe('feature tree row: no overlaps', () => {
  it('a hovered or selected row gives its action icons their own room (in flow, not laid over the name)', () => {
    const r = last((s) => /\.tree \.row:is\(:hover, \.sel, :focus-within\) \.row-actions$/.test(s));
    expect(r, 'rule for the shown actions').toBeTruthy();
    expect(r!.body).toMatch(/position:\s*static/);
    expect(r!.body).toMatch(/flex:\s*none/);
  });
  it('the id and type labels give way to the actions instead of sitting under them', () => {
    const r = last((s) => /\.tree \.row:is\(:hover, \.sel, :focus-within\) > :is\(\.row-id, \.row-type\)$/.test(s));
    expect(r!.body).toMatch(/display:\s*none/);
  });
  it('the name truncates with an ellipsis and can shrink below its text width', () => {
    const r = last((s) => s === '.tree .row .row-name')!;
    expect(r.body).toMatch(/min-width:\s*0/);
    expect(r.body).toMatch(/text-overflow:\s*ellipsis/);
    expect(r.body).toMatch(/white-space:\s*nowrap/);
  });
  it('the row never wraps its name onto the actions', () => {
    expect(css).toMatch(/\.tree \.row \{ flex-wrap: nowrap; \}/);
  });
  it('no desktop rule paints the actions over the name with a transparent patch and leaves the name full width', () => {
    // the old arrangement (absolute actions, transparent background) is only allowed while the row is idle
    const abs = rules.filter((r) => /^\.tree \.row \.row-actions$/.test(r.sel) && /position:\s*absolute/.test(r.body));
    expect(abs.length).toBeGreaterThan(0);
    expect(css).toMatch(/\.tree \.row:is\(:hover, \.sel, :focus-within\) \.row-actions \{ position: static/);
  });
});
