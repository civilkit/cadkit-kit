import { describe, expect, it } from 'vitest';
import { type ImportLine, openFcstdFile } from './fcstdFile';
import { DRAWN_ONLY, NO_HISTORY } from '@kit/fcstd';
import { because, headline } from '../../../freecad/src/words';
import { fcstdNotice } from './fcstdNotice';
import { filesEn } from './strings';

const t = (k: string, v?: Record<string, string | number>) => `${k} ${JSON.stringify(v ?? {})}`;
const step = (state: 'rebuilt' | 'held' | 'left') => ({ fc: 'Pad', label: 'Pad', type: 'PartDesign::Pad', state });
const part = (n: number) => ({ format: 'ck-part' as const, version: 1, name: 'a', seq: 1, features: Array.from({ length: n }, () => ({})) });

describe('notice of a FreeCAD import', () => {
  it('says which of the three results it is, and why', () => {
    expect(fcstdNotice({ kind: 'full', steps: [step('rebuilt'), step('rebuilt')], part: part(2) }, 'a', t)).toEqual({ text: 'files.fcstd.full {"name":"a","total":2}', level: 'info' });
    const p = fcstdNotice({ kind: 'partial', steps: [step('rebuilt'), step('held')], upTo: 'Pad', reason: 'Loft: a loft with\n rails.', part: part(2) }, 'a', t);
    expect(p.text).toContain('"rebuilt":1,"total":2,"upTo":"Pad","reason":"Loft: a loft with rails"'); expect(p.level).toBe('warn');
    expect(fcstdNotice({ kind: 'partial', steps: [step('held'), step('rebuilt')], reason: 'x', part: part(2) }, 'a', t).text).toBe('files.fcstd.some {"name":"a","rebuilt":1,"total":2,"reason":"x"}');
    expect(fcstdNotice({ kind: 'solid', steps: [step('held')], reason: 'x', part: part(1) }, 'a', t).text).toContain('files.fcstd.exact ');
    expect(fcstdNotice({ kind: 'solid', steps: [], reason: 'the file has no history', part: part(1) }, 'a', t)).toEqual({ text: 'files.fcstd.exactPlain {"name":"a"}', level: 'info' });
  });
  it('solids without a history in the file are told, in the words of the FreeCAD page', () => {
    const say = (k: string, v: Record<string, string | number> = {}) => (filesEn as Record<string, string>)[k].replace(/\{(\w+)\}/g, (_a, n: string) => String(v[n]));
    for (const [imported, drawn] of [[1, 0], [16, 0], [0, 1], [0, 12], [2, 7]]) {
      const r = { kind: 'full' as const, steps: [step('rebuilt'), step('held')], imported, drawn, part: part(2) }, n = fcstdNotice(r, 'a', say);
      expect(n.text).toContain(headline(r)); expect(n.level).toBe('info');
    }
    for (const [imported, drawn] of [[0, 1], [0, 12], [16, 8]]) {
      const r = { kind: 'full' as const, reason: DRAWN_ONLY, steps: [{ ...step('rebuilt'), drawn: true as const }], imported, drawn, part: part(2) }, n = fcstdNotice(r, 'a', say);
      expect(n.text).toContain(headline(r)); expect(n.text).toContain(`${because(r).text}.`); expect(n.text).not.toContain('Full history'); expect(n.level).toBe('info');
    }
    const still = { kind: 'full' as const, steps: [step('rebuilt')], part: part(2), imported: 1 }, sk = { sketch: 'S', label: 'S', why: 'x' };
    for (const notFollowing of [[sk], [sk, sk]]) expect(fcstdNotice({ ...still, notFollowing }, 'a', say).text).toContain(headline({ ...still, notFollowing }));
    const half = { kind: 'partial' as const, steps: [{ ...step('rebuilt'), drawn: true as const }, step('held')], reason: 'x', drawn: 1, part: part(2) };
    expect(fcstdNotice(half, 'a', say).text).toContain(headline(half)); expect(fcstdNotice({ ...half, steps: [step('rebuilt'), ...half.steps] }, 'a', say).text).toMatch(/2 of 3 steps rebuilt.* 1 part was drawn from its shape\.$/);
    expect(headline({ kind: 'full', steps: [], imported: 1 })).toBe('Full history, 1 part is an imported solid'); expect(headline({ kind: 'full', steps: [], imported: 16 })).toBe('Full history, 16 parts are imported solids');
    expect(fcstdNotice({ kind: 'solid', steps: [step('held')], reason: NO_HISTORY, imported: 1, part: part(1) }, 'a', t)).toEqual({ text: 'files.fcstd.exactPlain {"name":"a"}', level: 'info' });
  });
  it('a part that could not be checked is never called right; nothing at all is an error', () => {
    expect(fcstdNotice({ kind: 'none', steps: [], reason: 'no solid', part: part(1) }, 'a', t).text).toContain('files.fcstd.unchecked');
    expect(fcstdNotice({ kind: 'none', steps: [], reason: 'no solid', part: part(0) }, 'a', t).level).toBe('error');
  });
  it('names its steps while it works, loads the part in its own tab, then says one thing; the line always goes away', async () => {
    let line: ImportLine = null;
    const seen: unknown[] = [], said: string[] = [], shown: unknown[] = [];
    const host = (back: boolean) => ({ t, line: (n: ImportLine) => { line = n; }, transport: async () => ({}) as never, notify: (s: string) => { said.push(s); }, begin: () => {}, back: async () => back, show: async (p: unknown) => { seen.push(line?.phase); shown.push(p); } });
    const open = (async (_k: unknown, _b: unknown, name: string, o: { onStage(s: string): void }) => { o.onStage('checking'); seen.push((line as ImportLine)?.freecad); return { kind: 'full', steps: [step('rebuilt')], part: { ...part(1), name } }; }) as never;
    await openFcstdFile(new Uint8Array(), 'a b.FCStd', host(true), open);
    expect(seen).toEqual(['checking', 'building']); expect(shown).toHaveLength(1); expect(said).toHaveLength(1); expect(line).toBeNull();
    await openFcstdFile(new Uint8Array(), 'a.FCStd', host(false), open);
    expect(shown).toHaveLength(1); expect(said[1]).toContain('files.import.tabClosed');
    await expect(openFcstdFile(new Uint8Array(), 'a.FCStd', host(true), (async () => { throw new Error('x'); }) as never)).rejects.toThrow('x');
    expect(line).toBeNull();
  });
});
