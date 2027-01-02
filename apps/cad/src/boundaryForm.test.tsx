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
  it('the two curves of a two-curve surface are U1 and U2, named by their sheet', () => {
    const c = draw().container;
    expect(c.querySelector('[data-path="boundaries.0"]')!.textContent).toBe('Edge of Arch');
    expect(c.querySelector('[data-path="boundaries.2"]')!.textContent).toBe('Edge of Lower sheet');
    expect(c.querySelector('[data-slot="V1"]')!.textContent).toContain('Made for you');
  });
  it('lights the edge of the row under the pointer', () => {
    const lit: unknown[] = [];
    const c = draw((_p, r) => lit.push(r)).container;
    const row = c.querySelector('[data-path="boundaries.2"]')!;
    fireEvent.mouseEnter(row);
    fireEvent.mouseLeave(row);
    expect(lit).toEqual([{ kind: 'edge', faces: ['W2.S.e1'], at: [4, 5, 6] }, null]);
  });
  it('puts the row name on each edge in the view, and takes them away with the panel', async () => {
    const m = draw();
    await new Promise((r) => setTimeout(r, 50));
    const tags = [...document.querySelectorAll<HTMLElement>('.boundary-tag')];
    expect(tags.map((t) => [t.textContent, t.style.left, t.style.top])).toEqual([['U1', '100px', '200px'], ['U2', '400px', '500px']]);
    m.unmount();
    expect(document.querySelectorAll('.boundary-tag')).toHaveLength(0);
  });
});

describe('boundary surface panel', () => {
  it('shows a Magnitude for the tangent side only, and no face box for a sheet edge', () => {
    const c = mount().container;
    expect(c.querySelector('[data-path="magnitude.0"]')).not.toBeNull();
    expect(c.querySelector('[data-path="magnitude.2"]')).toBeNull();
    expect(c.querySelector('[data-path="neighbours.0"]')).toBeNull();
  });
  it('Pick beside a row asks the view for that row', () => {
    const m = mount();
    fireEvent.click(m.container.querySelector('[data-act="pick-1"]')!);
    expect(m.asked).toEqual(['boundaries.1']);
  });
  it('Clear empties a row', () => {
    const drafts: Array<Record<string, unknown>> = [];
    const r = render(<FeatureEditor feature={feature} onDraft={(d) => drafts.push(d)} onConfirm={() => {}} onCancel={() => {}} options={(a) => optionsFor(a, doc)} />);
    fireEvent.click(r.container.querySelector('[data-act="clear-0"]')!);
    expect((drafts.at(-1)!.boundaries as unknown[])[0]).toBeNull();
  });
  it('a new panel with nothing picked asks for U1 at once', async () => {
    const asked: string[] = [];
    const draft = { type: 'boundarySurface', id: 'B2', boundaries: [null, null, null, null], draftNew: true };
    render(<FeatureEditor feature={draft} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} onPickRequest={(p: string) => asked.push(p)} options={(a) => optionsFor(a, doc)} />);
    await new Promise((r) => setTimeout(r, 50));
    expect(asked).toEqual(['boundaries.0']);
  });
});

describe('the note about a single V curve', () => {
  const alert = (boundaries: unknown[]) => {
    const f = { ...feature, boundaries, continuity: ['G0', 'G0', 'G0', 'G0'] };
    const r = render(<FeatureEditor feature={f as never} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} options={(a) => optionsFor(a, doc)} />);
    const found = r.container.querySelector('[data-note="oneV"]');
    r.unmount();
    return !!found;
  };
  it('waits until both U curves are in: before that the panel is asking for U2', () => {
    const e = edge('W1.S.e1');
    expect(alert([e, e, null, null])).toBe(false);
    expect(alert([e, e, e, null])).toBe(true);
  });
});
