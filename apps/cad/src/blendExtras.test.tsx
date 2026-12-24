// Partial fillets and chamfers (start and end offsets along the edge) and a fillet's corner setback, in the editor (kit #71).
import { afterEach, describe, expect, it } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/preact';
import { FeatureEditor } from '@kit/ui';
import type { PartDoc } from '@ck/part-model';
import { optionsFor } from './FeatureOptions';
import './i18n';

afterEach(() => { cleanup(); try { localStorage.removeItem('kit.editor.collapsed'); } catch { /* */ } });
type Wire = Record<string, unknown>;
const doc = { features: [] } as unknown as PartDoc;
function mount(feature: Wire) {
  const drafts: Wire[] = [];
  const r = render(<FeatureEditor feature={feature} onDraft={(d) => drafts.push(d)} onConfirm={() => {}} onCancel={() => {}} options={(a) => optionsFor(a, doc)} />);
  // the offsets and the setback sit in a section that starts closed: open it
  const head = r.container.querySelector('[data-section="fillet.corners"] .fedit-sec-head, [data-section="chamfer.ends"] .fedit-sec-head');
  if (head && head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
  const input = (path: string) => r.container.querySelector(`[data-path="${path}"] input`) as HTMLInputElement | null;
  const set = (path: string, v: string) => { const i = input(path)!; fireEvent.input(i, { target: { value: v } }); fireEvent.change(i, { target: { value: v } }); };
  return { ...r, drafts, input, set };
}
const FILLET = { type: 'fillet', id: 'F3', radius: 2, edges: [] };
const CHAMFER = { type: 'chamfer', id: 'F3', chamferType: 'equal', distance: 2, edges: [] };

describe('partial fillet and chamfer', () => {
  it('both have a start and an end offset, 0 when unset; 0 removes the field', () => {
    for (const f of [FILLET, CHAMFER]) {
      const m = mount(f);
      expect(m.input('startOffset')!.value).toBe('0');
      m.set('startOffset', '3');
      expect(m.drafts.at(-1)).toMatchObject({ startOffset: 3 });
      m.set('endOffset', '1.5');
      expect(m.drafts.at(-1)).toMatchObject({ endOffset: 1.5 });
      m.set('startOffset', '0');
      expect(m.drafts.at(-1)!.startOffset ?? null).toBeNull();
      cleanup();
    }
  });
  it('a fillet has a corner setback; a chamfer has none', () => {
    const m = mount(FILLET);
    m.set('setback', '4');
    expect(m.drafts.at(-1)).toMatchObject({ setback: 4 });
    cleanup();
    expect(mount(CHAMFER).input('setback')).toBeNull();
  });
  it('a blend that follows tangent edges by itself takes no offsets (the kernel refuses them)', () => {
    expect(mount({ ...FILLET, propagate: true }).input('startOffset')).toBeNull();
  });
});

describe('variable chamfer', () => {
  it('is a chamfer type with a distance at each end, starting from the distance it had', () => {
    const m = mount(CHAMFER);
    const type = m.container.querySelector('[data-path="chamferType"] select') as HTMLSelectElement;
    fireEvent.change(type, { target: { value: 'variable' } });
    expect(m.drafts.at(-1)).toMatchObject({ chamferType: 'variable', startDistance: 2, endDistance: 2 });
    expect(m.input('distance')).toBeNull();
    expect(m.container.querySelector('[data-path="flip"]')).toBeNull();
    m.set('endDistance', '0.5');
    expect(m.drafts.at(-1)).toMatchObject({ endDistance: 0.5 });
    fireEvent.change(type, { target: { value: 'equal' } });
    expect(m.drafts.at(-1)).toMatchObject({ chamferType: 'equal', startDistance: null, endDistance: null });
  });
});
