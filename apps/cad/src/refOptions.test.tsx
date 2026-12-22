// Editor controls for kernel options the generic fields could not reach (kit #71, C): a circular pattern's reverse, the mirror plane, a draft's neutral plane.
import { afterEach, describe, expect, it } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/preact';
import { FeatureEditor } from '@kit/ui';
import type { PartDoc } from '@ck/part-model';
import { optionsFor } from './FeatureOptions';
import './i18n';

afterEach(cleanup);
type Wire = Record<string, unknown>;
const doc = { features: [{ type: 'sketch', id: 'F1' }, { type: 'plane', id: 'F2', name: 'Mid plane' }, { type: 'extrude', id: 'F3' }] } as unknown as PartDoc;

function mount(feature: Wire) {
  const drafts: Wire[] = [];
  const r = render(<FeatureEditor feature={feature} onDraft={(d) => drafts.push(d)} onConfirm={() => {}} onCancel={() => {}} options={(a) => optionsFor(a, doc)} />);
  const select = (path: string) => r.container.querySelector(`[data-path="${path}"] select`) as HTMLSelectElement | null;
  return { ...r, drafts, select };
}
const labels = (s: HTMLSelectElement) => [...s.options].map((o) => o.value);

describe('circular pattern: reverse direction', () => {
  it('is offered off by default, writes reverse: true and removes it again', () => {
    const m = mount({ type: 'cpattern', id: 'F4', seeds: ['F3'], count: 4, angle: 90, equal: true });
    const box = () => m.container.querySelector('[data-path="reverse"] input[type="checkbox"]') as HTMLInputElement;
    expect(box().checked).toBe(false);
    fireEvent.click(box());
    expect(m.drafts.at(-1)).toMatchObject({ reverse: true });
    fireEvent.click(box());
    expect(m.drafts.at(-1)).toMatchObject({ reverse: null });
  });
});

describe('mirror: the plane', () => {
  it('lists the standard planes and earlier plane features, and writes the choice', () => {
    const m = mount({ type: 'mirror', id: 'F4', seeds: ['F3'], plane: { kind: 'std', id: 'right' }, body: false });
    const s = m.select('plane')!;
    expect(s.value).toBe('std:right');
    expect(labels(s)).toEqual(['std:front', 'std:top', 'std:right', 'feature:F2']);
    fireEvent.change(s, { target: { value: 'feature:F2' } });
    expect(m.drafts.at(-1)).toMatchObject({ plane: { kind: 'feature', id: 'F2' } });
  });
  it('keeps the face a mirror already uses in the list', () => {
    const s = mount({ type: 'mirror', id: 'F4', seeds: ['F3'], plane: { kind: 'face', id: 'F3.C1' }, body: false }).select('plane')!;
    expect(s.value).toBe('face:F3.C1');
  });
});

describe('draft: the neutral plane', () => {
  it('can be changed', () => {
    const m = mount({ type: 'draft', id: 'F4', neutral: { kind: 'std', id: 'front' }, faces: ['F3.S.e1'], angle: 3, flip: false });
    const s = m.select('neutral')!;
    expect(s.value).toBe('std:front');
    fireEvent.change(s, { target: { value: 'std:top' } });
    expect(m.drafts.at(-1)).toMatchObject({ neutral: { kind: 'std', id: 'top' } });
  });
  it('is left alone when the file holds a neutral the list cannot name', () => {
    expect(mount({ type: 'draft', id: 'F4', neutral: { kind: 'frame', origin: [0, 0, 0] }, faces: ['F3.S.e1'], angle: 3 }).select('neutral')).toBeNull();
  });
});

describe('split face: the cutting plane', () => {
  const SPLIT = { type: 'splitLine', id: 'F4', faces: ['F3.C1'], plane: { kind: 'std', id: 'right' }, offset: 5 };
  it('has the plane, the offset along it and a flip', () => {
    const m = mount(SPLIT);
    fireEvent.change(m.select('plane')!, { target: { value: 'std:front' } });
    expect(m.drafts.at(-1)).toMatchObject({ plane: { kind: 'std', id: 'front' } });
    const offset = m.container.querySelectorAll('[data-path="offset"]');
    expect(offset.length).toBe(1);
    const flip = m.container.querySelector('[data-path="flip"] input[type="checkbox"]') as HTMLInputElement;
    fireEvent.click(flip);
    expect(m.drafts.at(-1)).toMatchObject({ flip: true });
    expect(m.container.querySelectorAll('[data-path="flip"]').length).toBe(1);
  });
  it('offers offset 0 when the file leaves it out, and nothing for a cut by a sketch', () => {
    expect(mount({ ...SPLIT, offset: undefined }).container.querySelector('[data-path="offset"]')).not.toBeNull();
    cleanup();
    expect(mount({ type: 'splitLine', id: 'F4', faces: ['F3.C1'], sketch: 'F1' }).container.querySelector('[data-path="flip"]')).toBeNull();
  });
});

describe('axis: what it is made from', () => {
  const AXIS = { type: 'axis', id: 'F4', refs: [{ kind: 'std', id: 'front' }, { kind: 'std', id: 'top' }] };
  it('a new axis shows its two planes and takes another', () => {
    const m = mount(AXIS);
    expect(m.select('from')!.value).toBe('planes');
    expect(m.select('planeA')!.value).toBe('std:front');
    fireEvent.change(m.select('planeB')!, { target: { value: 'std:right' } });
    expect(m.drafts.at(-1)).toMatchObject({ refs: [{ kind: 'std', id: 'front' }, { kind: 'std', id: 'right' }] });
  });
  it('can be a line instead: a world axis, and back to two planes', () => {
    const m = mount(AXIS);
    fireEvent.change(m.select('from')!, { target: { value: 'line' } });
    expect(m.drafts.at(-1)).toMatchObject({ refs: [{ kind: 'axis', axis: 'x' }] });
    fireEvent.change(m.select('along')!, { target: { value: 'axis:z' } });
    expect(m.drafts.at(-1)).toMatchObject({ refs: [{ kind: 'axis', axis: 'z' }] });
    fireEvent.change(m.select('from')!, { target: { value: 'planes' } });
    expect((m.drafts.at(-1) as { refs: unknown[] }).refs.length).toBe(2);
  });
  it('keeps the round face or the edge it was made from in the list', () => {
    const face = mount({ ...AXIS, refs: [{ kind: 'face', id: 'F3.S.e1' }] });
    expect(face.select('along')!.value).toBe('face:F3.S.e1');
    cleanup();
    expect(mount({ ...AXIS, refs: [{ kind: 'edge', faces: ['a', 'b'], at: [0, 0, 0] }] }).select('along')!.value).toBe('other');
  });
});
