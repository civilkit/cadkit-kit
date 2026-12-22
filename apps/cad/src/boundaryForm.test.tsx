// The Boundary surface panel: a tangent side has a Magnitude, a sheet edge needs no face typed, and Pick asks for that side.
import { afterEach, describe, expect, it } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/preact';
import { FeatureEditor } from '@kit/ui';
import type { PartDoc } from '@ck/part-model';
import { optionsFor } from './FeatureOptions';
import './i18n';

afterEach(cleanup);
const edge = (f: string) => ({ kind: 'edge', faces: [f], at: [0, 0, 0] });
const feature = { type: 'boundarySurface', id: 'B', boundaries: [edge('W1.S.e1'), edge('W2.S.e1')], continuity: ['G1', 'G0'] };
function mount() {
  const asked: string[] = [];
  const r = render(<FeatureEditor feature={feature} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} onPickRequest={(p: string) => asked.push(p)} options={(a) => optionsFor(a, { features: [feature] } as unknown as PartDoc)} />);
  return { ...r, asked };
}

const doc = { features: [{ type: 'surfaceExtrude', id: 'W1', name: 'Arch' }, { type: 'surfaceExtrude', id: 'W2', name: 'Lower sheet' }, feature] } as unknown as PartDoc;

describe('telling the sides apart', () => {
  const draw = (hover: (p: string, r: unknown) => void = () => {}) => {
    const sides = { ...feature, boundaries: [{ kind: 'edge', faces: ['W1.S.e1'], at: [1, 2, 3] }, { kind: 'edge', faces: ['W2.S.e1'], at: [4, 5, 6] }] };
    const view = { project: (at: number[]) => ({ x: at[0] * 100, y: at[1] * 100 }), onFrame: () => () => {} };
    return render(<FeatureEditor feature={sides} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} onRefHover={hover} options={(a) => optionsFor(a, doc, { view } as never)} />);
  };
  it('names each side by the feature its edge belongs to, not by a face name', () => {
    const c = draw().container;
    expect(c.querySelector('[data-path="boundaries.0"]')!.textContent).toBe('Edge of Arch');
    expect(c.querySelector('[data-path="boundaries.1"]')!.textContent).toBe('Edge of Lower sheet');
  });
  it('lights the edge of the row under the pointer', () => {
    const lit: unknown[] = [];
    const c = draw((_p, r) => lit.push(r)).container;
    const row = c.querySelector('[data-path="boundaries.1"]')!;
    fireEvent.mouseEnter(row);
    fireEvent.mouseLeave(row);
    expect(lit).toEqual([{ kind: 'edge', faces: ['W2.S.e1'], at: [4, 5, 6] }, null]);
  });
  it('puts the row number on each edge in the view, and takes them away with the panel', async () => {
    const m = draw();
    await new Promise((r) => setTimeout(r, 50));
    const tags = [...document.querySelectorAll<HTMLElement>('.boundary-tag')];
    expect(tags.map((t) => [t.textContent, t.style.left, t.style.top])).toEqual([['1', '100px', '200px'], ['2', '400px', '500px']]);
    m.unmount();
    expect(document.querySelectorAll('.boundary-tag')).toHaveLength(0);
  });
});

describe('boundary surface panel', () => {
  it('shows a Magnitude for the tangent side only, and no face box for a sheet edge', () => {
    const c = mount().container;
    expect(c.querySelector('[data-path="magnitude.0"]')).not.toBeNull();
    expect(c.querySelector('[data-path="magnitude.1"]')).toBeNull();
    expect(c.querySelector('[data-path="neighbours.0"]')).toBeNull();
    expect(c.querySelector('[data-note="count"]')).toBeNull();
  });
  it('Pick beside a side asks the view for that side', () => {
    const m = mount();
    fireEvent.click(m.container.querySelector('[data-act="replace-1"]')!);
    expect(m.asked).toEqual(['boundaries.1']);
  });
});
