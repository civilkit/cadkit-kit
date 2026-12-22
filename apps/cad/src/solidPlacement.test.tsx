// A torus and a coil have their centre, their New body / Add / Cut choice and (the coil) its length in the editor, as a sphere does (kit #71).
import { afterEach, describe, expect, it } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/preact';
import { FeatureEditor } from '@kit/ui';
import type { PartDoc } from '@ck/part-model';
import { optionsFor } from './FeatureOptions';
import './i18n';

afterEach(cleanup);
type Wire = Record<string, unknown>;
const doc = { features: [] } as unknown as PartDoc;
function mount(feature: Wire) {
  const drafts: Wire[] = [];
  const r = render(<FeatureEditor feature={feature} onDraft={(d) => drafts.push(d)} onConfirm={() => {}} onCancel={() => {}} options={(a) => optionsFor(a, doc)} />);
  const at = (path: string) => r.container.querySelectorAll(`[data-path="${path}"]`);
  const set = (path: string, v: string) => { const i = at(path)[0]!.querySelector('input')!; fireEvent.input(i, { target: { value: v } }); fireEvent.change(i, { target: { value: v } }); };
  const choose = (path: string, v: string) => fireEvent.change(at(path)[0]!.querySelector('select')!, { target: { value: v } });
  return { ...r, drafts, at, set, choose };
}
const TORUS = { type: 'torus', id: 'F3', op: 'add', center: [0, 0, 0], axis: 'z', majorRadius: 20, minorRadius: 4 };
const COIL = { type: 'coil', id: 'F3', op: 'add', center: [0, 0, 0], axis: 'z', radius: 10, wireRadius: 1, pitch: 4, revolutions: 5, leftHand: false };

describe('torus and coil placement', () => {
  it('each has a centre and the body choice, once', () => {
    for (const f of [TORUS, COIL]) {
      const m = mount(f);
      m.set('center.1', '7');
      expect(m.drafts.at(-1)).toMatchObject({ center: [0, 7, 0] });
      expect(m.at('center.0').length).toBe(1);
      expect(m.at('op').length).toBe(1);
      m.choose('op', 'cut');
      expect(m.drafts.at(-1)).toMatchObject({ op: 'cut' });
      cleanup();
    }
  });
  it('a coil\'s length is given by its revolutions or by its height', () => {
    const m = mount(COIL);
    expect(m.at('revolutions').length).toBe(1);
    expect(m.at('height').length).toBe(0);
    m.choose('lengthBy', 'height');
    expect(m.drafts.at(-1)).toMatchObject({ height: 20, revolutions: null });
    m.set('height', '32');
    expect(m.drafts.at(-1)).toMatchObject({ height: 32 });
    m.choose('lengthBy', 'revolutions');
    expect(m.drafts.at(-1)).toMatchObject({ revolutions: 8, height: null });
  });
});
