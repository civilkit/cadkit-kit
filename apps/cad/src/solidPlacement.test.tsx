// Sphere, torus, coil and pipe forms (SolidPlacement.tsx): size first, then axis and centre, then the same segmented Operation as Extrude; every field once,
// none left to the generic "Other" / "Operation" sections (UX audit, Dec 2026).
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
  const press = (path: string, v: string) => fireEvent.click(at(path)[0]!.querySelector(`button[data-value="${v}"]`)!);
  const titles = () => [...r.container.querySelectorAll('.fedit-sec-title')].map((e) => e.textContent);
  return { ...r, drafts, at, set, choose, press, titles };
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
      m.press('op', 'cut');
      expect(m.drafts.at(-1)).toMatchObject({ op: 'cut' });
      cleanup();
    }
  });
  it('a coil\'s length is given by its revolutions or by its height', () => {
    const m = mount(COIL);
    expect(m.at('revolutions').length).toBe(1);
    expect(m.at('height').length).toBe(0);
    m.press('lengthBy', 'height');
    expect(m.drafts.at(-1)).toMatchObject({ height: 20, revolutions: null });
    m.set('height', '32');
    expect(m.drafts.at(-1)).toMatchObject({ height: 32 });
    m.press('lengthBy', 'revolutions');
    expect(m.drafts.at(-1)).toMatchObject({ revolutions: 8, height: null });
  });
});

describe('the solid forms (UX audit)', () => {
  it('a coil: Size (radius, wire, pitch, length, hand), Placement (axis, centre), Operation, and no generic sections', () => {
    const m = mount(COIL);
    expect(m.titles()).toEqual(['Size', 'Placement', 'Operation']);
    for (const p of ['radius', 'wireRadius', 'pitch', 'revolutions', 'leftHand', 'axis', 'op']) expect(m.at(p).length, p).toBe(1);
    m.press('leftHand', 'left');
    expect(m.drafts.at(-1)).toMatchObject({ leftHand: true });
    m.press('axis', 'x');
    expect(m.drafts.at(-1)).toMatchObject({ axis: 'x' });
    m.set('pitch', '6');
    expect(m.drafts.at(-1)).toMatchObject({ pitch: 6 });
  });
  it('a torus: major and tube radius under Size', () => {
    const m = mount(TORUS);
    expect(m.titles()).toEqual(['Size', 'Placement', 'Operation']);
    m.set('minorRadius', '3');
    expect(m.drafts.at(-1)).toMatchObject({ minorRadius: 3 });
  });
  it('a sphere: radius, centre, operation; New shows the body name', () => {
    const m = mount({ type: 'sphere', id: 'F3', op: 'newBody', body: 'Ball', center: [0, 0, 0], radius: 5 });
    expect(m.titles()).toEqual(['Size', 'Placement', 'Operation']);
    expect(m.at('axis').length).toBe(0);
    expect((m.at('body')[0]!.querySelector('input') as HTMLInputElement).value).toBe('Ball');
  });
  it('a pipe: its path is a list of the open sketches and can be changed; a blank wall is solid', () => {
    const pdoc = { features: [
      { type: 'sketch', id: 'S1', name: 'Path A', plane: { kind: 'std', id: 'front' }, points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 10, y: 0 }], entities: [{ id: 'e1', type: 'line', p1: 'a', p2: 'b' }], constraints: [] },
      { type: 'sketch', id: 'S2', name: 'Path B', plane: { kind: 'std', id: 'front' }, points: [{ id: 'a', x: 0, y: 5 }, { id: 'b', x: 10, y: 5 }], entities: [{ id: 'e1', type: 'line', p1: 'a', p2: 'b' }], constraints: [] },
    ] } as unknown as PartDoc;
    const drafts: Wire[] = [];
    const r = render(<FeatureEditor feature={{ type: 'pipe', id: 'F3', op: 'add', path: { kind: 'sketch', id: 'S1' }, radius: 2 }} onDraft={(d) => drafts.push(d)} onConfirm={() => {}} onCancel={() => {}} options={(a) => optionsFor(a, pdoc)} />);
    const sel = r.container.querySelector('[data-path="path"] select') as HTMLSelectElement;
    expect([...sel.options].map((o) => o.textContent!.replace(/ \(S\d\)$/, ''))).toEqual(['Path A', 'Path B']);
    fireEvent.change(sel, { target: { value: 'S2' } });
    expect(drafts.at(-1)).toMatchObject({ path: { kind: 'sketch', id: 'S2' } });
    expect(r.container.querySelector('[data-note="pipe-solid"]')).not.toBeNull();
    const wall = r.container.querySelector('[data-path="wall"] input') as HTMLInputElement;
    fireEvent.input(wall, { target: { value: '0.5' } }); fireEvent.change(wall, { target: { value: '0.5' } });
    expect(drafts.at(-1)).toMatchObject({ wall: 0.5 });
    expect(r.container.querySelectorAll('[data-path="radius"]').length).toBe(1);
    expect([...r.container.querySelectorAll('.fedit-sec-title')].map((e) => e.textContent)).toEqual(['Path', 'Size', 'Operation']);
  });
  it('a dome says whether it is a cap or a dimple; a bounding solid shows what it surrounds and its padding', () => {
    const d = mount({ type: 'dome', id: 'F4', face: 'F2.C1', height: -3 });
    expect(d.at('height').length).toBe(1);
    expect(d.container.querySelector('[data-note="dome-kind"]')!.textContent).toMatch(/dimple/i);
    cleanup();
    const b = mount({ type: 'boundingSolid', id: 'F5', padding: 1 });
    expect((b.at('bodies')[0]!.querySelector('input') as HTMLInputElement).value).toBe('Every solid body');
    expect(b.at('padding').length).toBe(1);
  });
});
