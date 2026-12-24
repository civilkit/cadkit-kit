import { describe, expect, it } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/preact';
import { afterEach } from 'vitest';
import { FeatureEditor } from '@kit/ui';
import type { PartDoc } from '@ck/part-model';
import { optionsFor } from './FeatureOptions';
import { continuitiesFor, patchChoice, patchOf, guidesPatch, loftGuides, loftProfiles, move, nextFree, sweepGuides, sweepGuidesPatch, tensionOf, tensionPatch, loftCondition, loftConditionPatch, toggleKnit, sketchInfos, surfaceInfos, sweepTwistable } from './surfaceRules';
import { boundaryLoop, boundaryRefs, knitOps, openEdgesOf, thickenOps, trimSurfaceOps } from './featureCreators';
import { pickValue, type ViewEdge } from './featureCommands';
import './i18n';

afterEach(cleanup);
type Wire = Record<string, unknown>;

const sk = (id: string, closed: boolean): Wire => closed
  ? { type: 'sketch', id, name: 'S' + id, points: [{ id: 'c' }], entities: [{ id: 'k', type: 'circle', c: 'c', r: 1 }] }
  : { type: 'sketch', id, name: 'S' + id, points: [{ id: 'a' }, { id: 'b' }], entities: [{ id: 'l0', type: 'line', p1: 'a', p2: 'b' }] };
const DOC = { features: [sk('A', true), sk('B', true), sk('C', true), sk('G', false), { type: 'surfaceExtrude', id: 'W', sketch: 'A' }, { type: 'loft', id: 'L', sketches: ['A', 'B'], surface: true }] } as unknown as PartDoc;

describe('fill patch rules', () => {
  it('reads the patch (single unless it says nSided) and the continuities it takes', () => {
    expect([patchOf({}), patchOf({ patch: 'nSided' }), patchOf({ patch: 'x' })]).toEqual(['single', 'nSided', 'single']);
    expect(continuitiesFor('single')).toEqual(['G0', 'G1', 'G2', 'G3']);
    expect(continuitiesFor('nSided')).toEqual(['G0', 'G1']);
  });
  it('choosing N-sided keeps G0 or G1, replaces G2 and G3 by G0, and keeps a tolerance already set', () => {
    expect(patchChoice({ continuity: 'G1' }, 'nSided')).toEqual({ patch: 'nSided', patchTolerance: 1e-4 });
    expect(patchChoice({ continuity: 'G3' }, 'nSided')).toEqual({ patch: 'nSided', continuity: 'G0', patchTolerance: 1e-4 });
    expect(patchChoice({ patchTolerance: 0.5 }, 'nSided')).toMatchObject({ patchTolerance: 0.5 });
    expect(patchChoice({ patch: 'nSided', patchTolerance: 0.5 }, 'single')).toEqual({ patch: null, patchTolerance: null });
  });
});

describe('surface rules', () => {
  it('lists sketches by kind and surfaces by feature', () => {
    expect(sketchInfos(DOC).map((s) => [s.id, s.closed, s.open])).toEqual([['A', true, false], ['B', true, false], ['C', true, false], ['G', false, true]]);
    expect(surfaceInfos(DOC).map((s) => s.id)).toEqual(['W', 'L']);
    expect(surfaceInfos(DOC, 'W').map((s) => s.id)).toEqual(['L']);
  });
  it('moves, finds the next free item, and keeps at least one knit surface', () => {
    expect(move(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
    expect(move(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
    expect(nextFree(['a', 'b', 'c'], ['a', 'c'])).toBe('b');
    expect(toggleKnit(['a', 'b', 'c'], ['a'], 'a')).toEqual(['a']);
    expect(toggleKnit(['a', 'b', 'c'], ['c'], 'a')).toEqual(['a', 'c']);
  });
  it('reads and writes guides and tension in the kernel wire forms', () => {
    expect(loftGuides({ guides: ['G', { sketch: 'H' }] })).toEqual(['G', 'H']);
    expect(guidesPatch(['G'])).toEqual({ guides: [{ sketch: 'G' }] });
    expect(guidesPatch([])).toEqual({ guides: null });
    expect(tensionOf({ startNormal: true }, 'startNormal')).toBe(1);
    expect(tensionPatch('endNormal', 0)).toEqual({ endNormal: null });
    expect(sweepGuidesPatch([{ sketch: 'G', entity: 'l0' }])).toEqual({ guides: [{ kind: 'sketchCurve', sketch: 'G', entity: 'l0' }], twist: null });
    expect(sweepGuides({ guides: [{ kind: 'sketchCurve', sketch: 'G', entity: 'l0' }, { kind: 'edge' }] })).toEqual([{ sketch: 'G', entity: 'l0' }]);
    expect(loftProfiles({ sketches: ['A', 3, 'B'] })).toEqual(['A', 'B']);
  });
});

describe('surface edges', () => {
  const E = (key: string, faces: string[], a: number[], b: number[]): ViewEdge => ({ key, faces, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], pts: [a, b] });
  const edges = [E('W.P#0', ['W.P'], [0, 0, 0], [1, 0, 0]), E('W.P#1', ['W.P'], [1, 0, 0], [1, 1, 0]), E('W.P#2', ['W.P'], [5, 5, 0], [6, 5, 0]), E('S.1#0', ['S.1', 'S.2'], [0, 0, 0], [0, 0, 1])];
  it('open border edges have one face and belong to one surface', () => {
    expect(openEdgesOf('W', edges).map((e) => e.key)).toEqual(['W.P#0', 'W.P#1', 'W.P#2']);
    expect(openEdgesOf('X', edges)).toEqual([]);
  });
  it('a loop is the border chained end to end from the first edge', () => {
    expect(boundaryLoop(openEdgesOf('W', edges)).map((e) => e.key)).toEqual(['W.P#0', 'W.P#1']);
  });
  it('edge references take one face for a border edge and two for an inner edge', () => {
    expect(boundaryRefs(['W.P#0', 'S.1#0', 'nope'], edges)).toEqual([{ faces: ['W.P'], at: [0.5, 0, 0] }, { faces: ['S.1', 'S.2'], at: [0, 0, 0.5] }]);
    expect(pickValue('edges', ['W.P#1'], edges)).toEqual([{ faces: ['W.P'], at: [1, 0.5, 0] }]);
  });
});

function mount(feature: Wire, doc: PartDoc = DOC) {
  const drafts: Wire[] = [];
  const r = render(<FeatureEditor feature={feature} onDraft={(d) => drafts.push(d)} onConfirm={() => {}} onCancel={() => {}} onPickRequest={() => {}} options={(a) => optionsFor(a, doc)} />);
  const q = (s: string) => r.container.querySelector(s) as HTMLElement | null;
  return { ...r, drafts, q };
}

describe('surface editors', () => {
  it('loft: profile rows reorder, add and remove', () => {
    const m = mount({ type: 'loft', id: 'L9', op: 'add', sketches: ['A', 'B'] });
    const rows = () => [...m.container.querySelectorAll('[data-path="sketches"] .fedit-order-row')];
    expect(rows()).toHaveLength(2);
    fireEvent.click(rows()[0].querySelector('[data-act="down"]')!);
    expect(m.drafts.at(-1)).toMatchObject({ sketches: ['B', 'A'] });
    fireEvent.click(m.q('[data-path="sketches"] [data-act="add"]')!);
    expect((m.drafts.at(-1) as Wire).sketches).toEqual(['B', 'A', 'C']);
  });
  it('loft: a point sketch is listed as a Point profile; a point in the middle shows the rule, at an end it does not', () => {
    const pt: Wire = { type: 'sketch', id: 'P', name: 'SP', points: [{ id: 'p1' }], entities: [{ id: 'e', type: 'point', p: 'p1' }] };
    const doc = { features: [sk('A', true), sk('B', true), pt] } as unknown as PartDoc;
    const mid = mount({ type: 'loft', id: 'L9', sketches: ['A', 'P', 'B'] }, doc);
    expect(mid.q('[data-path="sketches"] select option[value="P"]')?.textContent).toMatch(/^Point/);
    expect(mid.q('[data-note="loftPointMiddle"]')).not.toBeNull();
    mid.unmount();
    const end = mount({ type: 'loft', id: 'L9', sketches: ['A', 'B', 'P'] }, doc);
    expect(end.q('[data-note="loftPointMiddle"]')).toBeNull();
    expect(end.q('[data-help="loftProfiles"]')).not.toBeNull();   // the point rule is explained behind the ? button
    end.unmount();
    const both = mount({ type: 'loft', id: 'L9', sketches: ['P', 'A', 'P'] }, doc);
    expect(both.q('[data-note="loftPointBoth"]')).not.toBeNull();
  });
  it('loft: profiles out of order along the axis show a warning with Auto-order, which sorts them', () => {
    const on = (id: string, off: number, pl: string): Wire[] => [{ type: 'plane', id: pl, mode: 'offset', base: { kind: 'std', id: 'right' }, offset: off }, { ...sk(id, true), plane: { kind: 'feature', id: pl } }];
    const doc = { features: [...on('A', 0, 'PA'), ...on('B', 10, 'PB'), ...on('C', 20, 'PC')] } as unknown as PartDoc;
    const bad = mount({ type: 'loft', id: 'L9', sketches: ['A', 'C', 'B'] }, doc);
    expect(bad.q('[data-note="loftOrder"]')).not.toBeNull();
    fireEvent.click(bad.q('[data-note="loftOrder"] [data-act="auto-order"]')!);
    expect(bad.drafts.at(-1)).toMatchObject({ sketches: ['A', 'B', 'C'] });
    bad.unmount();
    const ok = mount({ type: 'loft', id: 'L9', sketches: ['A', 'B', 'C'] }, doc);
    expect(ok.q('[data-note="loftOrder"]')).toBeNull();
  });
  it('loft: the last two profiles cannot be removed, a third can', () => {
    const m = mount({ type: 'loft', id: 'L9', sketches: ['A', 'B', 'C'] });
    const rm = () => [...m.container.querySelectorAll<HTMLButtonElement>('[data-path="sketches"] [data-act="remove"]')];
    expect(rm().every((b) => !b.disabled)).toBe(true);
    fireEvent.click(rm()[1]);
    expect(m.drafts.at(-1)).toMatchObject({ sketches: ['A', 'C'] });
  });
  it('loft: the guide list offers open sketches and writes {sketch} entries; surface hides the operation', () => {
    const m = mount({ type: 'loft', id: 'L9', sketches: ['A', 'B'] });
    fireEvent.click(m.q('[data-path="guides"] [data-act="add"]')!);
    expect(m.drafts.at(-1)).toMatchObject({ guides: [{ sketch: 'G' }] });
    expect(m.q('[data-path="op"]')).not.toBeNull();
    const s = mount({ type: 'loft', id: 'L9', sketches: ['A', 'B'], surface: true });
    expect(s.container.querySelector('[data-path="op"]')).toBeNull();
  });
  it('sweep: profile and path drop-downs; picking a path writes the reference object', () => {
    const m = mount({ type: 'sweep', id: 'S9', op: 'add', sketch: 'A', path: { kind: 'sketch', id: 'G' } });
    const path = m.q('[data-path="path"] select') as HTMLSelectElement;
    expect(path.value).toBe('G');
    expect([...(m.q('[data-path="sketch"] select') as HTMLSelectElement).options].map((o) => o.value)).toEqual(['A', 'B', 'C']);
    fireEvent.change(m.q('[data-path="sketch"] select')!, { target: { value: 'B' } });
    expect(m.drafts.at(-1)).toMatchObject({ sketch: 'B' });
  });
  it('fill: no Fairing and no Guide strength (the kernel builds the same patch for every value and warns fillFairingIgnored)', () => {
    const m = mount({ type: 'fill', id: 'F9', edges: [], continuity: 'G0', merge: true, fairing: 'plate', guideStrength: 0.9 });
    expect(m.q('[data-path="fairing"]')).toBeNull();
    expect(m.q('[data-path="guideStrength"]')).toBeNull();
    expect(m.q('[data-path="merge"] input')).not.toBeNull();
  });
  it('fill: a single face offers G0; G1 to G3 are shown off with the reason (they are refused unless the neighbours are flat with the patch)', () => {
    const m = mount({ type: 'fill', id: 'F9', edges: [], continuity: 'G0', merge: true });
    const opts = [...(m.q('[data-path="continuity"] select') as HTMLSelectElement).options];
    expect(opts.map((o) => [o.value, o.disabled])).toEqual([['G0', false], ['G1', true], ['G2', true], ['G3', true]]);
    expect(opts[1].title).toMatch(/N-sided/);
    // a saved single-face G2 fill still shows its value (the option is kept selectable while it is the current one)
    const old = mount({ type: 'fill', id: 'F9', edges: [], continuity: 'G2' });
    expect((old.q('[data-path="continuity"] select') as HTMLSelectElement).value).toBe('G2');
  });
  it('fill: a patch that reached less than it asked for says so, with the measured angle', () => {
    const doc = DOC;
    const marker = { fill: { patch: 'nSided', continuity: 'G1', reached: 'G0', measured: { angle: 89.9999 } } };
    const r = render(<FeatureEditor feature={{ type: 'fill', id: 'F9', edges: [], patch: 'nSided', continuity: 'G1' }} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} onPickRequest={() => {}}
      options={(a) => optionsFor(a, doc, { marker: (id: string) => (id === 'F9' ? marker : null) } as never)} />);
    const warn = r.container.querySelector('[data-note="fillReached"]');
    expect(warn?.textContent).toMatch(/G0/);
    expect(warn?.textContent).toMatch(/90/);
    r.unmount();
    const ok = render(<FeatureEditor feature={{ type: 'fill', id: 'F9', edges: [], patch: 'nSided', continuity: 'G1' }} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} onPickRequest={() => {}}
      options={(a) => optionsFor(a, doc, { marker: () => ({ fill: { continuity: 'G1', reached: 'G1' } }) } as never)} />);
    expect(ok.container.querySelector('[data-note="fillReached"]')).toBeNull();
  });
  it('fill: the Patch choice (Single / N-sided) shows the tolerance and G0 / G1 only for N-sided', () => {
    const m = mount({ type: 'fill', id: 'F9', edges: [], continuity: 'G2', merge: true });
    expect([...(m.q('[data-path="patch"] select') as HTMLSelectElement).options].map((o) => o.value)).toEqual(['single', 'nSided']);
    expect((m.q('[data-path="patch"] select') as HTMLSelectElement).value).toBe('single');
    expect(m.q('[data-path="patchTolerance"]')).toBeNull();
    expect([...(m.q('[data-path="continuity"] select') as HTMLSelectElement).options].map((o) => o.value)).toEqual(['G0', 'G1', 'G2', 'G3']);
    fireEvent.change(m.q('[data-path="patch"] select')!, { target: { value: 'nSided' } });
    // G2 is refused by an N-sided patch, so it falls back to G0; the tolerance starts at the kernel default
    expect(m.drafts.at(-1)).toMatchObject({ patch: 'nSided', continuity: 'G0', patchTolerance: 1e-4 });
  });
  it('fill: an N-sided fill offers G0 and G1, a tolerance, no fairing, and goes back to Single cleanly', () => {
    const m = mount({ type: 'fill', id: 'F9', edges: [], continuity: 'G1', merge: true, patch: 'nSided', patchTolerance: 0.01 });
    expect([...(m.q('[data-path="continuity"] select') as HTMLSelectElement).options].map((o) => o.value)).toEqual(['G0', 'G1']);
    expect(m.q('[data-path="fairing"]')).toBeNull();
    expect(m.q('[data-help="fill"]')).not.toBeNull();   // what an N-sided patch is, behind the section's ? button
    expect(m.container.querySelector('[data-path="patchTolerance"] input')).not.toBeNull();
    fireEvent.change(m.q('[data-path="patch"] select')!, { target: { value: 'single' } });
    expect(m.drafts.at(-1)).toMatchObject({ patch: null, patchTolerance: null });
  });
  it('knit: one check per surface body, the knit itself excluded', () => {
    const m = mount({ type: 'knit', id: 'K9', surfaces: ['W'], solid: false });
    expect([...m.container.querySelectorAll('[data-path^="surfaces."]')].map((x) => x.getAttribute('data-path'))).toEqual(['surfaces.W', 'surfaces.L']);
    fireEvent.click(m.q('[data-path="surfaces.L"] input')!);
    expect((m.drafts.at(-1) as Wire).surfaces).toEqual(['W', 'L']);
  });
  it('trim: a tool surface replaces the plane', () => {
    const m = mount({ type: 'trimSurface', id: 'T9', surface: 'W', plane: { kind: 'face', id: 'F1' } });
    fireEvent.change(m.q('[data-path="toolSurface"] select')!, { target: { value: 'L' } });
    expect(m.drafts.at(-1)).toMatchObject({ toolSurface: 'L', plane: null });
  });
});

describe('selection to feature', () => {
  const doc = { features: [{ type: 'plane', id: 'P1' }, { type: 'surfacePlanar', id: 'SP', sketch: 'x' }, { type: 'surfaceExtrude', id: 'W', sketch: 'y' }, { type: 'extrude', id: 'E', sketch: 'z' }] } as unknown as PartDoc;
  const ctx = (selection: string[], selectedId: string | null = null, mode = 'face') => ({ doc, selection, mode, box: { min: [0, 0, 0], max: [10, 10, 10] }, edges: [] as ViewEdge[], selectedId });
  it('faces of two surfaces: the first is trimmed by the second', () => {
    expect(trimSurfaceOps(ctx(['SP.P', 'W.S.k1']))).toEqual([{ op: 'add', feature: { type: 'trimSurface', surface: 'SP', mutual: false, flip: false, toolSurface: 'W' } }]);
  });
  it('a surface face and a solid face: the solid face plane trims the surface', () => {
    expect(trimSurfaceOps(ctx(['W.S.k1', 'E.C1']))).toEqual([{ op: 'add', feature: { type: 'trimSurface', surface: 'W', mutual: false, flip: false, plane: { kind: 'face', id: 'E.C1' } } }]);
  });
  it('knit joins the picked surfaces, else the tree one, else all', () => {
    const ids = (c: ReturnType<typeof ctx>) => ((knitOps(c) as unknown as Array<{ feature: { surfaces: string[] } }>)[0].feature.surfaces);
    expect(ids(ctx(['W.S.k1', 'SP.P']))).toEqual(['W', 'SP']);
    expect(ids(ctx([], 'SP'))).toEqual(['SP']);
    expect(ids(ctx([]))).toEqual(['SP', 'W']);
  });
  it('thicken starts from the surface a picked face belongs to', () => {
    expect((thickenOps(ctx(['SP.P'])) as unknown as Array<{ feature: { surface: string } }>)[0].feature.surface).toBe('SP');
  });
});

describe('loft end conditions', () => {
  it('reads the old start and end tension as a directional condition at 90 degrees', () => {
    expect(loftCondition({ startNormal: 2 }, 3, 0)).toEqual({ type: 'directional', angle: 90, weight: 2 });
    expect(loftCondition({ endNormal: true }, 3, 2)).toEqual({ type: 'directional', angle: 90, weight: 1 });
    expect(loftCondition({}, 3, 0).type).toBe('free');
    expect(loftCondition({ startNormal: 2 }, 3, 1).type).toBe('free');   // a middle profile has no old form
  });
  it('writes free and a 90 degree directional in the old form, anything else in conditions', () => {
    expect(loftConditionPatch({}, 3, 0, { type: 'directional', angle: 90, weight: 2 })).toEqual({ startNormal: 2, conditions: null });
    expect(loftConditionPatch({ startNormal: 2 }, 3, 0, { type: 'free', angle: 90, weight: 1 })).toEqual({ startNormal: null, conditions: null });
    const p = loftConditionPatch({ startNormal: 2 }, 3, 2, { type: 'directional', angle: 60, weight: 1.5 });
    expect(p).toEqual({ endNormal: null, conditions: [null, null, { type: 'directional', angle: 60, weight: 1.5 }] });
    expect(loftCondition({ ...p }, 3, 2)).toEqual({ type: 'directional', angle: 60, weight: 1.5 });
    // changing the other end keeps the first one's entry
    const q = loftConditionPatch({ conditions: p.conditions }, 3, 0, { type: 'directional', angle: 45, weight: 1 });
    expect(q.conditions).toEqual([{ type: 'directional', angle: 45, weight: 1 }, null, { type: 'directional', angle: 60, weight: 1.5 }]);
  });
});

describe('sweep twist availability', () => {
  const path = (id: string, pts: Array<[number, number]>, types: string[] = []): Wire => ({ type: 'sketch', id, points: pts.map(([x, y], i) => ({ id: 'p' + i, x, y })), entities: pts.slice(1).map((_, i) => ({ id: 'e' + i, type: types[i] ?? 'line', p1: 'p' + i, p2: 'p' + (i + 1) })) });
  const doc = { features: [path('ONE', [[0, 0], [30, 0]]), path('SAME', [[0, 0], [10, 0], [30, 0]]), path('BENT', [[0, 0], [10, 0], [10, 10]]), path('ARC', [[0, 0], [10, 10]], ['arc'])] } as unknown as PartDoc;
  const eff = (id: string, kind = 'sketch'): Wire => ({ path: { kind, id } });
  it('is offered for one line or lines in one direction, and while no path is chosen', () => {
    expect([sweepTwistable(doc, eff('ONE')), sweepTwistable(doc, eff('SAME')), sweepTwistable(doc, {})]).toEqual([true, true, true]);
  });
  it('is hidden for a bent path, an arc and a curve feature (the kernel answers notImplemented)', () => {
    expect([sweepTwistable(doc, eff('BENT')), sweepTwistable(doc, eff('ARC')), sweepTwistable(doc, eff('H', 'curve'))]).toEqual([false, false, false]);
  });
});

describe('trim surface tool = plane', () => {
  it('offers a plane to pick once the tool is a plane, and writes it', () => {
    const doc = { features: [{ type: 'surfaceExtrude', id: 'W', sketch: 'A' }] } as unknown as PartDoc;
    const m = mount({ type: 'trimSurface', id: 'T', surface: 'W', plane: { kind: 'std', id: 'top' } }, doc);
    const sel = m.q('[data-path="plane"] select') as HTMLSelectElement | null;
    expect(sel).not.toBeNull();
    fireEvent.change(sel!, { target: { value: 'std:front' } });
    expect(JSON.stringify(m.drafts.at(-1))).toContain('"front"');
  });
});
