// The editors of Extruded, Revolved, Offset and Match surface, and the Trim form's plane case: each kernel option the panel offers is
// reachable and writes the field the kernel reads (surfaceOptions.kernel.test.ts proves each one changes the geometry).
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/preact';
import { FeatureEditor } from '@kit/ui';
import type { PartDoc } from '@ck/part-model';
import { optionsFor } from './FeatureOptions';
import { matchReadout } from './surfaceForms';
import './i18n';

afterEach(cleanup);
type Wire = Record<string, unknown>;
const DOC = { features: [{ type: 'sketch', id: 'S1', name: 'Outline', points: [], entities: [] }, { type: 'surfacePlanar', id: 'P1', name: 'Planar', sketch: 'S1' }, { type: 'surfaceExtrude', id: 'W', name: 'Wall', sketch: 'S1' }] } as unknown as PartDoc;

function mount(feature: Wire, actions?: Record<string, unknown>) {
  const drafts: Wire[] = [];
  const r = render(<FeatureEditor feature={feature} onDraft={(d) => drafts.push(d)} onConfirm={() => {}} onCancel={() => {}} onPickRequest={() => {}} options={(a) => optionsFor(a, DOC, actions as never)} />);
  const q = (s: string) => r.container.querySelector(s) as HTMLElement | null;
  const sel = (path: string) => q(`[data-path="${path}"] select`) as HTMLSelectElement;
  return { ...r, drafts, q, sel };
}

describe('Extruded and Revolved surface', () => {
  it('offers Blind and Mid plane, the depth and Flip direction (the command never wrote flip, so it could not be set before)', () => {
    const m = mount({ type: 'surfaceExtrude', id: 'X1', sketch: 'S1', end: 'blind', depth: 15 });
    expect([...m.sel('end').options].map((o) => o.value)).toEqual(['blind', 'mid']);
    expect(m.q('[data-path="depth"] input')).not.toBeNull();
    fireEvent.click(m.q('[data-path="flip"] input')!);
    expect(m.drafts.at(-1)).toMatchObject({ flip: true });
    fireEvent.change(m.sel('end'), { target: { value: 'mid' } });
    expect(m.drafts.at(-1)).toMatchObject({ end: 'mid', flip: null });
  });
  it('a mid-plane surface has no side to flip: Flip is not shown', () => {
    const m = mount({ type: 'surfaceExtrude', id: 'X1', sketch: 'S1', end: 'mid', depth: 15 });
    expect(m.q('[data-path="flip"]')).toBeNull();
  });
  it('a revolved surface has the angle and Flip', () => {
    const m = mount({ type: 'surfaceRevolve', id: 'V1', sketch: 'S1', axis: 'ax', end: 'blind', angle: 90 });
    expect(m.q('[data-path="angle"] input')).not.toBeNull();
    expect(m.q('[data-path="depth"]')).toBeNull();
    fireEvent.click(m.q('[data-path="flip"] input')!);
    expect(m.drafts.at(-1)).toMatchObject({ flip: true });
  });
});

describe('Offset surface', () => {
  it('a surface body is chosen from a list (not typed as an id), and Other side and Keep the source are offered', () => {
    const m = mount({ type: 'surfaceOffset', id: 'O1', surface: 'P1', distance: 3 });
    expect([...m.sel('surface').options].map((o) => o.value)).toEqual(['P1', 'W']);
    expect(m.q('input[type=text][value="P1"]')).toBeNull();
    fireEvent.click(m.q('[data-path="flip"] input')!);
    expect(m.drafts.at(-1)).toMatchObject({ flip: true });
    expect((m.q('[data-path="keep"] input') as HTMLInputElement).checked).toBe(true);
    fireEvent.click(m.q('[data-path="keep"] input')!);
    expect(m.drafts.at(-1)).toMatchObject({ keep: false });
  });
  it('an offset of picked faces has no source body to keep', () => {
    const m = mount({ type: 'surfaceOffset', id: 'O1', faces: ['E.C1'], distance: 3 });
    expect(m.q('[data-path="surface"]')).toBeNull();
    expect(m.q('[data-path="keep"]')).toBeNull();
    expect(m.q('[data-path="flip"] input')).not.toBeNull();
  });
});

describe('Match surface', () => {
  it('offers the continuity, the rows that move and the tangent mode', () => {
    const m = mount({ type: 'matchSurface', id: 'M1', target: {}, reference: {}, continuity: 'G2' });
    expect([...m.sel('continuity').options].map((o) => o.value)).toEqual(['G0', 'G1', 'G2', 'G3']);
    expect([...m.sel('tangentMode').options].map((o) => o.value)).toEqual(['keepParam', 'project']);
    fireEvent.change(m.sel('tangentMode'), { target: { value: 'project' } });
    expect(m.drafts.at(-1)).toMatchObject({ tangentMode: 'project' });
    expect(m.q('[data-path="scope"] input')).not.toBeNull();
    expect(m.q('[data-section="other"], .fedit-sec[data-sec="other"]')).toBeNull();
  });
  it('says what it reached, and warns when it is short of what it asked', () => {
    expect(matchReadout({ matchSurface: { continuity: 'G2', reached: 'G1', measured: { gap: 0, angle: 0.01 } } })).toMatchObject({ short: true, reached: 'G1' });
    const ok = mount({ type: 'matchSurface', id: 'M1', continuity: 'G2' }, { marker: () => ({ matchSurface: { continuity: 'G2', reached: 'G2', measured: { gap: 1e-9, angle: 0.0028 } } }) });
    expect(ok.q('[data-note="matchReached"]')?.textContent).toMatch(/Reached G2/);
    expect(ok.q('[data-note="matchReached"]')?.className).not.toMatch(/warn/);
    ok.unmount();
    const short = mount({ type: 'matchSurface', id: 'M1', continuity: 'G3' }, { marker: () => ({ matchSurface: { continuity: 'G3', reached: 'G2', measured: { gap: 0, angle: 0 } } }) });
    expect(short.q('[data-note="matchReached"]')?.className).toMatch(/warn/);
  });
});

describe('Trim surface', () => {
  it('Trim both surfaces is offered with a tool surface only (with a plane it only splits the kept sheet in two faces)', () => {
    const plane = mount({ type: 'trimSurface', id: 'T1', surface: 'P1', plane: { kind: 'std', id: 'right' } });
    expect(plane.q('[data-path="mutual"]')).toBeNull();
    plane.unmount();
    const tool = mount({ type: 'trimSurface', id: 'T1', surface: 'P1', toolSurface: 'W', mutual: true });
    expect(tool.q('[data-path="mutual"] input')).not.toBeNull();
    fireEvent.change(tool.sel('toolSurface'), { target: { value: '' } });
    expect(tool.drafts.at(-1)).toMatchObject({ toolSurface: null, mutual: null });
  });
});
