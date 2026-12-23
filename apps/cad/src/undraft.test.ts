// A draft (a refused first try kept in its editor, `draftNew`) that is brought back from the tree is an ordinary feature from then on.
import { afterEach, describe, expect, it } from 'vitest';
import { Session, type EditOp } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { undraft } from './undraft';

const unsuppress = (id: string, value: unknown = false): EditOp => ({ op: 'set', id, path: 'suppressed', value });
const doc = { features: [{ id: 'F1', suppressed: true, draftNew: true }, { id: 'F2', suppressed: true }] };

describe('undraft', () => {
  const real = { op: 'replace', id: 'F1', feature: { id: 'F1' } };
  it('replaces the draft with the feature without the flag', () => expect(undraft(doc, [unsuppress('F1')])).toEqual([real]));
  it('also when the unsuppress removes the field', () => expect(undraft(doc, [unsuppress('F1', null)])).toEqual([real]));
  it('leaves everything else as it is', () => {
    for (const ops of [[unsuppress('F2')], [unsuppress('F1', true)], [{ op: 'set', id: 'F1', path: 'name', value: 'x' } as EditOp]]) expect(undraft(doc, ops)).toBe(ops);
  });
});

describe('unsuppressing a saved draft on the real kernel', () => {
  const sessions: Session[] = [];
  afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
  it('builds without a warning about the flag', async () => {
    const features = [
      { id: 'F1', type: 'sketch', plane: { kind: 'std', id: 'top' }, constraints: [], points: [{ id: 'c', x: 0, y: 0 }], entities: [{ id: 'e1', type: 'circle', c: 'c', r: 10 }] },
      { id: 'F2', type: 'extrude', sketch: 'F1', op: 'add', end: 'blind', depth: 5, suppressed: true, draftNew: true },
    ];
    const s = await Session.open({ ...emptyPart(), features } as unknown as PartDoc); sessions.push(s);
    const r = await s.edit(undraft({ features }, [unsuppress('F2')]));
    expect(r.ok).toBe(true);
    expect(JSON.stringify((await s.regenReport()).warnings ?? [])).not.toContain('draftNew');
  }, 120_000);
});
