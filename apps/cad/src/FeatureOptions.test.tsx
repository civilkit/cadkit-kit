import { afterEach, describe, expect, it } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/preact';
import { FeatureEditor } from '@kit/ui';
import { optionsFor } from './FeatureOptions';
import { commonPickFace } from './optionRules';
import { rememberRoundPick, tangentChainOn } from './roundChain';
import './i18n';

afterEach(() => { cleanup(); try { localStorage.removeItem('kit.editor.collapsed'); } catch { /* */ } });
type Wire = Record<string, unknown>;

function mount(feature: Wire, extra: Partial<Parameters<typeof FeatureEditor>[0]> = {}, opts: { foldOptions?: boolean } = {}) {
  // the Options section folds while its values are neutral; these tests look inside it, so it starts open unless a test is about the fold
  try { if (opts.foldOptions) localStorage.removeItem('kit.editor.collapsed'); else localStorage.setItem('kit.editor.collapsed', JSON.stringify({ options: false })); } catch { /* none */ }
  const drafts: Wire[] = [];
  const picks: string[] = [];
  const r = render(<FeatureEditor feature={feature} onDraft={(d) => drafts.push(d)} onConfirm={() => {}} onCancel={() => {}} onPickRequest={(p) => picks.push(p)} options={optionsFor} {...extra} />);
  const q = (path: string) => r.container.querySelector(`[data-path="${path}"]`) as HTMLElement | null;
  const sel = (path: string) => q(path)!.querySelector('select') as HTMLSelectElement;
  const num = (path: string) => q(path)!.querySelector("input") as HTMLInputElement;
  const box = (path: string) => q(path)!.querySelector('input[type="checkbox"]') as HTMLInputElement;
  const texts = (el: HTMLSelectElement) => [...el.options].map((o) => o.textContent);
  return { ...r, drafts, picks, q, sel, num, box, texts };
}

const EXTRUDE = { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 5 };

describe('extrude options', () => {
  it('lists the end conditions the kernel cuts, with labels', () => {
    const m = mount(EXTRUDE);
    expect(m.texts(m.sel('end'))).toEqual(['Blind', 'Mid plane', 'Through all', 'Through all, both ways', 'Up to next', 'To object']);
    expect(m.num('depth').value).toBe('5');
    expect(m.q('endRef')).toBeNull();
    expect(m.q('sketch')).not.toBeNull();   // the generic profile section stays
    expect(m.container.querySelectorAll('[data-path="depth"]').length).toBe(1);   // not drawn twice
  });
  it('the Options section is folded while flip, draft, end scale and twist are all neutral, and says what is set once one is', () => {
    const neutral = mount(EXTRUDE, {}, { foldOptions: true });
    expect(neutral.container.querySelector('[data-section="options"]')!.classList.contains('closed')).toBe(true);
    expect(neutral.q('draft')).toBeNull();
    cleanup();
    const tapered = mount({ ...EXTRUDE, draft: 5 }, {}, { foldOptions: true });
    const sec = tapered.container.querySelector('[data-section="options"]')!;
    expect(sec.classList.contains('closed')).toBe(false);   // a feature that uses an option shows it
    expect(tapered.q('draft')).not.toBeNull();
    cleanup();
    const flipped = mount({ ...EXTRUDE, flip: true }, {}, { foldOptions: true });
    expect(flipped.q('flip')).not.toBeNull();
  });
  it('through hides the depth and removes it from the draft; blind brings it back', () => {
    const m = mount(EXTRUDE);
    fireEvent.change(m.sel('end'), { target: { value: 'through' } });
    expect(m.drafts.at(-1)).toMatchObject({ end: 'through', depth: null });
    expect(m.q('depth')).toBeNull();
    fireEvent.change(m.sel('end'), { target: { value: 'blind' } });
    expect(m.q('depth')).not.toBeNull();
  });
  it('mid and through both hide flip and draft', () => {
    const m = mount(EXTRUDE);
    expect(m.q('flip')).not.toBeNull();
    expect(m.q('draft')).not.toBeNull();
    fireEvent.change(m.sel('end'), { target: { value: 'mid' } });
    expect(m.q('flip')).toBeNull();
    expect(m.q('draft')).toBeNull();
    expect(m.num('depth')).not.toBeNull();
  });
  it('draft angle shows the outward box only once set', () => {
    const m = mount(EXTRUDE);
    expect(m.q('draftOut')).toBeNull();
    fireEvent.change(m.num('draft'), { target: { value: '5' } });
    expect(m.drafts.at(-1)).toEqual({ draft: 5 });
    fireEvent.click(m.box('draftOut'));
    expect(m.drafts.at(-1)).toEqual({ draft: 5, draftOut: true });
    fireEvent.change(m.num('draft'), { target: { value: '0' } });
    expect(m.drafts.at(-1)).toMatchObject({ draft: null, draftOut: null });
    expect(m.q('draftOut')).toBeNull();
  });
  it('flip is written true or removed', () => {
    const m = mount(EXTRUDE);
    fireEvent.click(m.box('flip'));
    expect(m.drafts.at(-1)).toEqual({ flip: true });
    fireEvent.click(m.box('flip'));
    expect(m.drafts.at(-1)).toEqual({ flip: null });
  });
  it('an end the editor does not offer stays selectable so the kernel can report it', () => {
    const m = mount({ ...EXTRUDE, end: 'upToFace' });
    expect(m.sel('end').value).toBe('upToFace');
  });
});

describe('To object and From object', () => {
  it('To object swaps the depth for a reference with a Pick button, a list of planes and bodies, and an offset', () => {
    const m = mount(EXTRUDE);
    fireEvent.change(m.sel('end'), { target: { value: 'toObject' } });
    expect(m.drafts.at(-1)).toMatchObject({ end: 'toObject', depth: null });
    expect(m.q('depth')).toBeNull();
    expect(m.q('endRef')).not.toBeNull();
    expect(m.q('endOffset')).not.toBeNull();
    fireEvent.click(m.q('endRef')!.querySelector('button.fedit-pick')!);
    expect(m.picks).toEqual(['endRef']);
  });
  it('a picked face lands in the draft as a reference and shows in words', () => {
    const m = mount({ ...EXTRUDE, end: 'toObject' }, { picked: { path: 'endRef', value: { kind: 'face', id: 'F2.S.e1' } } });
    expect(m.drafts.at(-1)).toMatchObject({ endRef: { kind: 'face', id: 'F2.S.e1' } });
    const r = mount({ ...EXTRUDE, end: 'toObject', endRef: { kind: 'face', id: 'F2.C1' } });
    expect(r.sel('endRef').value).toBe('picked');
    expect(r.texts(r.sel('endRef'))[0]).toBe('Face F2.C1');
  });
  it('a plane from the list becomes the reference', () => {
    const m = mount({ ...EXTRUDE, end: 'toObject' });
    expect(m.texts(m.sel('endRef')).slice(0, 4)).toEqual(['Pick a face, corner or body, or choose', 'Front Plane', 'Top Plane', 'Right Plane']);
    fireEvent.change(m.sel('endRef'), { target: { value: 'std:top' } });
    expect(m.drafts.at(-1)).toEqual({ endRef: { kind: 'std', id: 'top' } });
    fireEvent.change(m.num('endOffset'), { target: { value: '2' } });
    expect(m.drafts.at(-1)).toMatchObject({ endOffset: 2 });
  });
  it('the start: the sketch plane by default, From object adds its own reference and offset', () => {
    const m = mount(EXTRUDE);
    expect(m.sel('start').value).toBe('sketch');
    expect(m.q('startRef')).toBeNull();
    fireEvent.change(m.sel('start'), { target: { value: 'fromObject' } });
    expect(m.drafts.at(-1)).toMatchObject({ start: 'fromObject' });
    expect(m.q('startRef')).not.toBeNull();
    expect(m.q('startOffset')).not.toBeNull();
    fireEvent.click(m.q('startRef')!.querySelector('button.fedit-pick')!);
    expect(m.picks).toEqual(['startRef']);
    fireEvent.change(m.sel('start'), { target: { value: 'sketch' } });
    expect(m.drafts.at(-1)).toMatchObject({ start: null, startRef: null, startOffset: null });
  });
  it('mid and through have no start choice', () => {
    const m = mount({ ...EXTRUDE, end: 'mid' });
    expect(m.q('start')).toBeNull();
  });
  it('a cut has the same choices', () => {
    const m = mount({ ...EXTRUDE, op: 'cut', end: 'toObject', endRef: { kind: 'feature', id: 'P1' } });
    expect(m.q('endRef')).not.toBeNull();
    expect(m.sel('endRef').value).toBe('feature:P1');
  });
});

describe('the operation of a solid feature', () => {
  const pressed = (m: ReturnType<typeof mount>) => [...m.q('op')!.querySelectorAll('button')].find((b) => b.getAttribute('aria-checked') === 'true')?.textContent;
  const press = (m: ReturnType<typeof mount>, label: string) => fireEvent.click([...m.q('op')!.querySelectorAll('button')].find((b) => b.textContent === label)!);
  it('offers New body, Add, Cut and Intersect, and a body the feature names shows as New body with its name', () => {
    const m = mount({ ...EXTRUDE, op: 'newBody', body: 'Case' });
    expect([...m.q('op')!.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['New', 'Add', 'Cut', 'Intersect']);
    expect(pressed(m)).toBe('New');
    expect((m.q('body')!.querySelector('input') as HTMLInputElement).value).toBe('Case');
    expect(m.container.querySelectorAll('[data-path="body"]')).toHaveLength(1);   // the generic field is hidden
  });
  it('choosing New body gives it a free name, choosing Add drops the name, and a name can be typed', () => {
    const m = mount(EXTRUDE);
    expect(m.q('body')).toBeNull();
    press(m, 'New');
    expect(m.drafts.at(-1)).toMatchObject({ op: 'newBody', body: 'Body 1' });
    const n = mount({ ...EXTRUDE, op: 'newBody', body: 'Body 1' });
    const input = n.q('body')!.querySelector('input') as HTMLInputElement;
    fireEvent.input(input, { target: { value: ' Lid ' } });
    fireEvent.change(input, { target: { value: ' Lid ' } });
    expect(n.drafts.at(-1)).toMatchObject({ body: 'Lid' });
    press(n, 'Add');
    expect(n.drafts.at(-1)).toMatchObject({ op: 'add', body: null });
  });
});

describe('revolve options', () => {
  const REV = { type: 'revolve', id: 'F2', op: 'add', sketch: 'F1', axis: 'ax', end: 'blind', angle: 360 };
  it('has an angle, blind / mid only, and keeps the axis pick', () => {
    const m = mount(REV);
    expect(m.texts(m.sel('end'))).toEqual(['Blind', 'Mid plane']);
    expect(m.num('angle').value).toBe('360');
    expect(m.q('depth')).toBeNull();
    expect(m.q('axis')).not.toBeNull();
    fireEvent.change(m.num('angle'), { target: { value: '90' } });
    expect(m.drafts.at(-1)).toEqual({ angle: 90 });
    fireEvent.change(m.sel('end'), { target: { value: 'mid' } });
    expect(m.drafts.at(-1)).toMatchObject({ end: 'mid' });
    expect(m.q('angle')!.textContent).toContain('Total angle');
  });
});

describe('chamfer options', () => {
  it('two distances on a ring of edges that list their faces in a mixed order measure distance 1 on the face they all border', () => {
    const ring = [['R', 'A'], ['B', 'R'], ['R', 'C'], ['D', 'R']].map((faces, i) => ({ faces, at: [i, 0, 0] }));
    const m = mount({ type: 'chamfer', id: 'F3', chamferType: 'equal', distance: 2, edges: ring });
    fireEvent.change(m.sel('chamferType'), { target: { value: 'distances' } });
    expect(m.drafts.at(-1)).toMatchObject({ chamferType: 'distances', face: 'R' });
    fireEvent.change(m.sel('chamferType'), { target: { value: 'equal' } });
    expect(m.drafts.at(-1)).toMatchObject({ chamferType: 'equal', face: null });
    expect(commonPickFace({ edges: [{ faces: ['R', 'A'] }, { faces: ['X', 'Y'] }] })).toBeNull();
  });
  const CH = { type: 'chamfer', id: 'F3', chamferType: 'equal', distance: 2, edges: [] };
  it('shows the fields of each type', () => {
    const m = mount(CH);
    expect(m.texts(m.sel('chamferType'))).toEqual(['Equal distance', 'Two distances', 'Distance and angle', 'Variable']);
    expect(m.q('distance2')).toBeNull();
    expect(m.q('angle')).toBeNull();
    fireEvent.change(m.sel('chamferType'), { target: { value: 'distances' } });
    expect(m.drafts.at(-1)).toMatchObject({ chamferType: 'distances', distance2: 2 });
    expect(m.num('distance2').value).toBe('2');
    expect(m.q('distance')!.textContent).toContain('Distance 1');
    fireEvent.change(m.sel('chamferType'), { target: { value: 'angle' } });
    expect(m.drafts.at(-1)).toMatchObject({ chamferType: 'angle', distance2: null, angle: 45 });
    expect(m.q('distance2')).toBeNull();
    expect(m.num('angle').value).toBe('45');
  });
});

describe('fillet options from the kernel (blendOptions)', () => {
  const EDGE = { faces: ['F2.C1', 'F2.S.e1'], at: [10, 0, 5] };
  const REPLY = { fillet: { circular: { ok: true }, conic: { ok: false, reason: 'A conic round needs a smooth edge.' }, chordal: { ok: true }, curvature: { ok: true }, variableRadius: { ok: false, reason: 'A variable radius needs one edge.' }, fullRound: { ok: true } } };
  const mountWith = async (feature: Wire, reply: unknown) => {
    const calls: unknown[][] = [];
    const actions = { blendOptions: async (...a: unknown[]) => { calls.push(a); return reply as never; } };
    const r = render(<FeatureEditor feature={feature} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} options={(a) => optionsFor(a, null, actions as never)} />);
    await new Promise((res) => setTimeout(res, 600));   // the kernel is asked once, 450 ms after the last pick
    return { ...r, calls };
  };
  it('asks the kernel for the picked edges and greys out what it refuses, with its reason', async () => {
    const m = await mountWith({ type: 'fillet', id: 'F3', radius: 2, edges: [EDGE] }, REPLY);
    expect(m.calls[0]).toEqual(['fillet', [EDGE], 'F3']);
    const opts = [...(m.container.querySelector('[data-path="profile"] select') as HTMLSelectElement).options];
    expect(opts.map((o) => o.disabled)).toEqual([false, true, false, false]);
    expect(opts[1].title).toBe('A conic round needs a smooth edge.');
    expect(opts[1].textContent).toMatch(/not for these edges/);
    const type = (k: string) => m.container.querySelector(`[data-path="filletType"] [data-value="${k}"]`) as HTMLButtonElement;
    expect(type('variable').disabled).toBe(true);
    expect(type('variable').title).toBe('A variable radius needs one edge.');
    expect(type('fullRound').disabled).toBe(false);
    expect(type('constant').getAttribute('aria-checked')).toBe('true');
  });
  it('the chamfer panel greys out the types the kernel refuses for the picked edges, with its reason', async () => {
    const reply = { chamfer: { equal: { ok: true }, distances: { ok: false, reason: 'Two distances need a straight edge or a spline rim.' }, angle: { ok: true } } };
    const m = await mountWith({ type: 'chamfer', id: 'F3', distance: 2, edges: [EDGE] }, reply);
    expect(m.calls[0]).toEqual(['chamfer', [EDGE], 'F3']);
    const opts = [...(m.container.querySelector('[data-path="chamferType"] select') as HTMLSelectElement).options];
    expect(opts.map((o) => o.disabled)).toEqual([false, true, false, false]);
    expect(opts[1].title).toBe('Two distances need a straight edge or a spline rim.');
  });
  it('without picked edges or an answer nothing is greyed out', async () => {
    const m = await mountWith({ type: 'fillet', id: 'F3', radius: 2, edges: [] }, null);
    expect(m.calls.length).toBe(0);
    expect([...(m.container.querySelector('[data-path="profile"] select') as HTMLSelectElement).options].some((o) => o.disabled)).toBe(false);
  });
  it('hides the sharp corners choice when the kernel says it changes nothing (no paragraph about it); a smooth one stays, with the reason, switchable back', async () => {
    const why = 'Corner style applies only to the top or bottom edges of a profile with curved and straight sides.';
    const reply = { fillet: { circular: { ok: true }, cornerStyle: { ok: false, reason: why } } };
    const open = (r: { container: Element }) => { const h = r.container.querySelector('[data-section="fillet.corners"] .fedit-sec-head')!; if (h.getAttribute('aria-expanded') === 'false') fireEvent.click(h); };
    const a = await mountWith({ type: 'fillet', id: 'F3', radius: 2, edges: [EDGE] }, reply);
    open(a);
    expect(a.container.querySelector('[data-path="cornerStyle"]')).toBeNull();
    expect(a.container.querySelector('[data-path="blendWhy"]')).toBeNull();
    expect(a.container.textContent).not.toContain(why);
    cleanup();
    const b = await mountWith({ type: 'fillet', id: 'F3', radius: 2, edges: [EDGE], cornerStyle: 'smooth' }, reply);
    open(b);
    expect((b.container.querySelector('[data-path="cornerStyle"] select') as HTMLSelectElement).disabled).toBe(false);
    expect(b.container.querySelector('[data-path="cornerWhy"]')?.textContent).toBe(why);
    cleanup();
    const c = await mountWith({ type: 'fillet', id: 'F3', radius: 2, edges: [EDGE] }, { fillet: { cornerStyle: { ok: true } } });
    open(c);
    expect((c.container.querySelector('[data-path="cornerStyle"] select') as HTMLSelectElement).disabled).toBe(false);
  });
  it('the sharp corners choice writes smooth, and removes the field for the default mitre', () => {
    const m = mount({ type: 'fillet', id: 'F3', radius: 2, edges: [] });
    fireEvent.click(m.container.querySelector('[data-section="fillet.corners"] .fedit-sec-head')!);
    expect(m.texts(m.sel('cornerStyle'))).toEqual(['Crease (mitre)', 'Smooth blend']);
    fireEvent.change(m.sel('cornerStyle'), { target: { value: 'smooth' } });
    expect(m.drafts.at(-1)).toMatchObject({ cornerStyle: 'smooth' });
    cleanup();
    const n = mount({ type: 'fillet', id: 'F3', radius: 2, edges: [], cornerStyle: 'smooth' });
    const head = n.container.querySelector('[data-section="fillet.corners"] .fedit-sec-head')!;
    expect(head.textContent).toContain('Smooth blend');   // the closed section's summary says a setting is changed
    if (head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
    expect(n.sel('cornerStyle').value).toBe('smooth');
    fireEvent.change(n.sel('cornerStyle'), { target: { value: 'mitre' } });
    expect(n.drafts.at(-1)).toMatchObject({ cornerStyle: null });
  });
});

describe('fillet options', () => {
  const FI = { type: 'fillet', id: 'F3', radius: 2, edges: [] };
  it('variable radius swaps the radius for a start and an end radius', () => {
    const m = mount(FI);
    expect(m.num('radius').value).toBe('2');
    const type = (k: string) => m.container.querySelector(`[data-path="filletType"] [data-value="${k}"]`) as HTMLButtonElement;
    expect([...m.container.querySelectorAll('[data-path="filletType"] button')].map((b) => b.textContent)).toEqual(['Constant', 'Variable', 'Two distances', 'Full round']);
    fireEvent.click(type('variable'));
    expect(m.drafts.at(-1)).toMatchObject({ filletType: 'variable', radii: [2, 2] });
    expect(m.q('radius')).toBeNull();
    fireEvent.change(m.num('radii1'), { target: { value: '5' } });
    expect(m.drafts.at(-1)).toMatchObject({ radii: [2, 5] });
    fireEvent.click(type('constant'));
    expect(m.drafts.at(-1)).toMatchObject({ filletType: null, radii: null, radius: 2 });
  });
  it('profile shows its parameter', () => {
    const m = mount(FI);
    expect(m.texts(m.sel('profile'))).toEqual(['Circular', 'Conic', 'Chordal', 'Curvature continuous (G2)']);
    expect(m.q('rho')).toBeNull();
    fireEvent.change(m.sel('profile'), { target: { value: 'conic' } });
    expect(m.num('rho').value).toBe('0.5');
    fireEvent.change(m.sel('profile'), { target: { value: 'curvature' } });
    expect(m.q('rho')).toBeNull();
    expect(m.num('shape').value).toBe('0.5');
    fireEvent.change(m.sel('profile'), { target: { value: 'chord' } });
    expect(m.q('radius')!.textContent).toContain('Chord width');
  });
});

describe('shell options', () => {
  it('thickness and grow outward; the unread inside flag is gone', () => {
    const m = mount({ type: 'shell', id: 'F3', faces: ['F2.C1'], thickness: 1, inside: false });
    expect(m.num('thickness').value).toBe('1');
    expect(m.q('inside')).toBeNull();
    fireEvent.click(m.box('outward'));
    expect(m.drafts.at(-1)).toEqual({ outward: true });
    expect(m.q('faces')).not.toBeNull();   // the face list keeps its pick button
  });

  it('own walls: the selected faces are added (not an open face, not twice), each with a wall of its own, and the last one removed clears the field', () => {
    const actions = { selectedFaces: () => ['F2.C1', 'F2.C2~1', 'F2.C3', 'F3.S.e1'], closeWithLine: () => {}, asSurface: () => {} };
    const m = mount({ type: 'shell', id: 'F3', faces: ['F2.C1'], thickness: 2, faceThickness: [{ face: 'F2.C3', thickness: 5 }] }, { options: (a) => optionsFor(a, null, actions as never) });
    expect(m.num('faceThickness.0.thickness').value).toBe('5');
    expect(m.q('faceThickness.raw')).toBeNull();                      // the raw field is not shown next to the list
    fireEvent.click(m.container.querySelector('[data-act="add-own-wall"]')!);
    expect(m.drafts.at(-1)).toEqual({ faceThickness: [{ face: 'F2.C3', thickness: 5 }, { face: 'F2.C2', thickness: 2 }] });   // C1 is open, C3 is there already, the ~1 split suffix is dropped, a face the shell made itself is left out
    fireEvent.click(m.container.querySelectorAll('[data-path="faceThickness"] [data-act="remove"]')[0]!);
    expect(m.drafts.at(-1)).toEqual({ faceThickness: [{ face: 'F2.C2', thickness: 2 }] });
  });

  it('an own wall of 0 or less says so inline, under its row (not only behind the header icon)', () => {
    const m = mount({ type: 'shell', id: 'F3', faces: ['F2.C1'], thickness: 2, faceThickness: [{ face: 'F2.C3', thickness: 0 }, { face: 'F2.C2', thickness: 3 }] });
    const bad = m.container.querySelectorAll('[data-testid="own-wall-bad"]');
    expect(bad).toHaveLength(1);
    expect(bad[0].textContent).toMatch(/more than 0 mm/);
  });

  it('own walls are for inward shells: with Grow outward on the list is gone', () => {
    const m = mount({ type: 'shell', id: 'F3', faces: ['F2.C1'], thickness: 2, outward: true });
    expect(m.q('faceThickness')).toBeNull();
  });
});

describe('other features', () => {
  it('a hole keeps the plain editor', () => {
    const m = mount({ type: 'hole', id: 'F4', sketch: 'F1', diameter: 2 });
    expect(m.container.querySelector('[data-section]')).toBeNull();
  });
});

describe('rib options', () => {
  const RIB = { type: 'rib', id: 'F4', sketch: 'F3', thickness: 2 };
  it('offers the side, a fillet radius and a draft angle next to the generic thickness and flip', () => {
    const m = mount(RIB);
    expect(m.texts(m.sel('side'))).toEqual(['Both sides (centred)', 'Along the sketch normal', 'Against the sketch normal']);
    expect(m.sel('side').value).toBe('both');
    expect(m.num('fillet').value).toBe('0');
    expect(m.num('draft').value).toBe('0');
    expect(m.q('thickness')).not.toBeNull();   // the generic fields stay
    expect(m.container.querySelectorAll('[data-path="side"]').length).toBe(1);   // not drawn twice
  });
  it('a side is written, both removes the field', () => {
    const m = mount(RIB);
    fireEvent.change(m.sel('side'), { target: { value: 'right' } });
    expect(m.drafts.at(-1)).toEqual({ side: 'right' });
    fireEvent.change(m.sel('side'), { target: { value: 'both' } });
    expect(m.drafts.at(-1)).toEqual({ side: null });
  });
  it('a fillet radius and a draft angle are written; zero removes them', () => {
    const m = mount({ ...RIB, fillet: 0.5, draft: 2 });
    expect(m.num('fillet').value).toBe('0.5');
    expect(m.num('draft').value).toBe('2');
    fireEvent.change(m.num('fillet'), { target: { value: '0.8' } });
    expect(m.drafts.at(-1)).toEqual({ fillet: 0.8 });
    fireEvent.change(m.num('draft'), { target: { value: '4' } });
    expect(m.drafts.at(-1)).toMatchObject({ draft: 4 });
    fireEvent.change(m.num('draft'), { target: { value: '0' } });
    expect(m.drafts.at(-1)).toMatchObject({ draft: null });
  });
  it('the bodies it extends to: all by default, the ticked ones once a body is named', () => {
    const doc = { format: 'ck-part', version: 1, features: [
      { type: 'extrude', id: 'F2', op: 'newBody', body: 'Base', sketch: 'F1' },
      { type: 'extrude', id: 'F5', op: 'newBody', body: 'Lid', sketch: 'F1' },
      RIB,
    ] } as never;
    const m = mount(RIB, { options: (a) => optionsFor(a, doc) });
    expect(m.q('target')!.textContent).toContain('Extend to');
    expect(m.box('target.all').checked).toBe(true);
    fireEvent.click(m.box('target.Base'));
    expect(m.drafts.at(-1)).toEqual({ target: [{ body: 'Base' }] });
  });
  it('without a named body there is no body choice', () => {
    const m = mount(RIB);
    expect(m.q('target')).toBeNull();
  });
});

describe('full round fillet', () => {
  const FI = { type: 'fillet', id: 'F3', radius: 2, edges: [] };
  it('the box swaps the radius for three face fields with Pick buttons, and back', () => {
    const m = mount(FI);
    fireEvent.click(m.container.querySelector('[data-path="filletType"] [data-value="fullRound"]')!);
    expect(m.drafts.at(-1)).toMatchObject({ filletType: 'fullRound', radii: null });
    expect(m.q('tangentChain')).toBeNull();
    expect(m.container.querySelector('[data-section="fillet.corners"]')).toBeNull();
    expect(m.q('radius')).toBeNull();
    expect(m.q('profile')).toBeNull();
    expect(m.q('edges')).toBeNull();
    for (const k of ['side1', 'center', 'side2']) expect(m.q(k)).not.toBeNull();
    fireEvent.click(m.q('center')!.querySelector('button')!);
    expect(m.picks).toEqual(['center']);
  });
  it('a full round shows the picked faces and choosing Constant removes them', () => {
    const m = mount({ ...FI, filletType: 'fullRound', side1: 'F2.C1', center: 'F2.S.e1', side2: 'F2.C0' });
    expect((m.q('center')!.querySelector('input') as HTMLInputElement).value).toBe('F2.S.e1');
    fireEvent.click(m.container.querySelector('[data-path="filletType"] [data-value="constant"]')!);
    expect(m.drafts.at(-1)).toMatchObject({ filletType: null, side1: null, center: null, side2: null });
  });
});

describe('extrude twist', () => {
  it('twist shows its axis only once set, and excludes the draft', () => {
    const m = mount(EXTRUDE);
    expect(m.q('twistCentreX')).toBeNull();
    fireEvent.change(m.num('twist'), { target: { value: '90' } });
    expect(m.drafts.at(-1)).toMatchObject({ twist: 90, draft: null });
    expect(m.q('twistCentreX')).not.toBeNull();
    expect(m.q('draft')).toBeNull();
    fireEvent.change(m.num('twistCentreX'), { target: { value: '5' } });
    expect(m.drafts.at(-1)).toMatchObject({ twist: 90, twistCentre: [5, 0] });
    fireEvent.change(m.num('twist'), { target: { value: '0' } });
    expect(m.drafts.at(-1)).toMatchObject({ twist: null, twistCentre: null });
  });
  it('a draft hides the twist, up to next hides it, and it is not offered for a revolve', () => {
    expect(mount({ ...EXTRUDE, draft: 5 }).q('twist')).toBeNull();
    expect(mount({ ...EXTRUDE, end: 'upToNext', depth: undefined }).q('twist')).toBeNull();
    expect(mount({ type: 'revolve', id: 'F2', sketch: 'F1', end: 'blind', angle: 360 }).q('twist')).toBeNull();
  });
});

describe('loft centre line and connectors', () => {
  const sk = (id: string, closed: boolean) => ({
    type: 'sketch', id, name: id, plane: { kind: 'std', id: 'front' },
    points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 1, y: 0 }, { id: 'c', x: 1, y: 1 }],
    entities: closed ? [{ id: 'e1', type: 'line', p1: 'a', p2: 'b' }, { id: 'e2', type: 'line', p1: 'b', p2: 'c' }, { id: 'e3', type: 'line', p1: 'c', p2: 'a' }] : [{ id: 'e1', type: 'line', p1: 'a', p2: 'b' }],
    constraints: [],
  });
  const doc = { features: [sk('S1', true), sk('S2', true), sk('S3', false)] } as never;
  const LOFT = { type: 'loft', id: 'F4', sketches: ['S1', 'S2'] };
  const mountLoft = (f: Wire) => mount(f, { options: (a: never) => optionsFor(a, doc) });
  it('the centre line is a list of the open sketches; choosing one sets it, None removes it', () => {
    const m = mountLoft(LOFT);
    const sel = m.container.querySelector('select[data-path="centreLine"]') as HTMLSelectElement;
    expect(Array.from(sel.options).map((o) => o.value)).toEqual(['', 'S3']);
    fireEvent.change(sel, { target: { value: 'S3' } });
    expect(m.drafts.at(-1)).toMatchObject({ centreLine: { sketch: 'S3' } });
    fireEvent.change(sel, { target: { value: '' } });
    expect(m.drafts.at(-1)).toMatchObject({ centreLine: null });
  });
  it('curve features and 3D sketches are offered as guides and centre line, and are written {curve: id}', () => {
    const d3 = { type: 'sketch3d', id: 'P3', name: 'Path', points: [], entities: [] };
    const cc = { type: 'compositeCurve', id: 'C1', name: 'Rail', curves: [] };
    const hx = { type: 'helix', id: 'H1', sketch: 'S3' };
    const doc2 = { features: [sk('S1', true), sk('S2', true), sk('S3', false), d3, cc, hx, { type: 'loft', id: 'F9', sketches: ['S1', 'S2'] }] } as never;
    const m = mount({ type: 'loft', id: 'F9', sketches: ['S1', 'S2'] }, { options: (a: never) => optionsFor(a, doc2) });
    const sel = m.container.querySelector('select[data-path="centreLine"]') as HTMLSelectElement;
    expect(Array.from(sel.options).map((o) => o.value)).toEqual(['', 'S3', 'curve:P3', 'curve:C1', 'curve:H1']);
    fireEvent.change(sel, { target: { value: 'curve:C1' } });
    expect(m.drafts.at(-1)).toMatchObject({ centreLine: { curve: 'C1' } });
    fireEvent.click(m.container.querySelector('[data-path="guides"] [data-act="add"]')!);
    expect(m.drafts.at(-1)).toMatchObject({ guides: [{ sketch: 'S3' }] });
  });
  it('the joined-curve editor has a Blend curve checkbox that sets bridge', () => {
    const m = mount({ type: 'compositeCurve', id: 'C1', curves: [] }, { options: (a: never) => optionsFor(a, { features: [] } as never) });
    const box = m.container.querySelector('[data-path="bridge"] input') as HTMLInputElement;
    fireEvent.click(box);
    expect(m.drafts.at(-1)).toMatchObject({ bridge: true });
    fireEvent.click(box);
    expect(m.drafts.at(-1)).toMatchObject({ bridge: null });
  });
  it('twist: Auto and Degrees set it, None removes it; face sections are kept and not listed for editing', () => {
    const m = mountLoft(LOFT);
    const sel = m.container.querySelector('[data-path="twistMode"] select') as HTMLSelectElement;
    fireEvent.change(sel, { target: { value: 'auto' } });
    expect(m.drafts.at(-1)).toMatchObject({ twist: 'auto' });
    fireEvent.change(sel, { target: { value: 'deg' } });
    expect(m.drafts.at(-1)).toMatchObject({ twist: 90 });
    fireEvent.change(sel, { target: { value: 'none' } });
    expect(m.drafts.at(-1)).toMatchObject({ twist: null });
    const f = mountLoft({ type: 'loft', id: 'F4', sketches: [{ kind: 'face', id: 'A.C1' }, { kind: 'face', id: 'B.C0' }], twist: 45 });
    expect(f.q('sketches')).toBeNull();
    expect(f.container.querySelector('[data-note="loftFaces"]')).not.toBeNull();
    expect((f.q('twist')!.querySelector('input') as HTMLInputElement).value).toBe('45');
  });
  it('Loft between two faces: the button asks for a pick; a face-section loft has none-edit list', () => {
    const picks: string[] = [];
    const m = mount(LOFT, { options: (a: never) => optionsFor({ ...(a as object), onPickRequest: (x: string) => picks.push(x) } as never, doc) });
    (m.container.querySelector('[data-act="pick-faces"]') as HTMLElement).click();
    expect(picks).toEqual(['sections']);
  });
  it('a connector per profile: a number sets it, blank removes it', () => {
    const m = mountLoft(LOFT);
    const inp = (i: number) => m.q('connectors.' + i)!.querySelector('input') as HTMLInputElement;
    fireEvent.change(inp(1), { target: { value: '0.25' } });
    expect(m.drafts.at(-1)).toMatchObject({ connectors: [null, 0.25] });
    fireEvent.change(inp(1), { target: { value: '' } });
    expect(m.drafts.at(-1)).toMatchObject({ connectors: null });
  });
  it('rail smoothing is offered from three profiles on: natural by default, choosing local or automatic sets it', () => {
    const two = mountLoft(LOFT);
    expect(two.q('railSmoothing')).toBeNull();
    const three = mountLoft({ ...LOFT, sketches: ['S1', 'S2', 'S1'] });
    const sel = three.container.querySelector('select[data-path="railSmoothing"], [data-path="railSmoothing"] select') as HTMLSelectElement;
    expect(sel.value).toBe('natural');
    fireEvent.change(sel, { target: { value: 'local' } });
    expect(three.drafts.at(-1)).toMatchObject({ railSmoothing: 'local' });
    fireEvent.change(sel, { target: { value: 'auto' } });
    expect(three.drafts.at(-1)).toMatchObject({ railSmoothing: 'auto' });
  });
});

describe('variable thicken', () => {
  const TH = { type: 'thicken', id: 'F3', surface: 'F2', thickness: 4, side: 'front' };
  it('the box swaps the thickness for a ramp with stops', () => {
    const m = mount(TH);
    expect(m.num('thickness').value).toBe('4');
    expect(m.q('surfaces')).not.toBeNull();   // the surfaces are a list, not a text box
    fireEvent.click(m.box('thicknessAt'));
    expect(m.drafts.at(-1)).toMatchObject({ thickness: null, thicknessAt: { along: [0, 0, 1], stops: [[0, 4], [10, 2]] } });
    expect(m.q('thickness')).toBeNull();
  });
  it('edits stops, the axis, adds and removes', () => {
    const at = { along: [0, 0, 1], stops: [[0, 4], [48, 1]] };
    const m = mount({ ...TH, thickness: undefined, thicknessAt: at });
    fireEvent.change(m.q('stop1t')!.querySelector('input')!, { target: { value: '2' } });
    expect(m.drafts.at(-1)).toMatchObject({ thicknessAt: { stops: [[0, 4], [48, 2]] } });
    fireEvent.change(m.sel('along'), { target: { value: 'x' } });
    expect(m.drafts.at(-1)).toMatchObject({ thicknessAt: { along: [1, 0, 0] } });
    expect((m.container.querySelector('[data-act="remove-stop"]') as HTMLButtonElement).disabled).toBe(true);   // two stops is the least
    fireEvent.click(m.container.querySelector('[data-act="add-stop"]')!);
    expect((m.drafts.at(-1)!.thicknessAt as { stops: unknown[] }).stops).toHaveLength(3);
    expect((m.container.querySelector('[data-act="remove-stop"]') as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(m.box('thicknessAt'));
    expect(m.drafts.at(-1)).toMatchObject({ thicknessAt: null, thickness: 4 });
  });
});

describe('tangent chain toggle (fillet and chamfer)', () => {
  const seeds = [{ faces: ['T', 'A'], at: [1, 0, 0] }];
  const all = [...seeds, { faces: ['T', 'B'], at: [2, 0, 0] }, { faces: ['T', 'C'], at: [3, 0, 0] }];
  it('is on by default, and switching it re-applies the choice to the feature\'s edges', () => {
    try { localStorage.removeItem('cad.tangentChain'); } catch { /* */ }
    rememberRoundPick(seeds, all);
    const m = mount({ type: 'fillet', id: 'F3', radius: 2, edges: all });
    expect(m.box('tangentChain').checked).toBe(true);
    expect(m.q('tangentChainNote')!.textContent).toContain('2');
    expect(m.q('roundTotal')!.textContent).toContain('3');
    fireEvent.click(m.box('tangentChain'));
    expect(m.drafts.at(-1)).toMatchObject({ edges: seeds });
    expect(tangentChainOn()).toBe(false);
    fireEvent.click(m.box('tangentChain'));
    expect(m.drafts.at(-1)).toMatchObject({ edges: all });
    expect(tangentChainOn()).toBe(true);
  });
  it('switched on for an edge list of unknown origin, it follows the chain on the body the feature is applied to; off again restores the list', async () => {
    try { localStorage.setItem('cad.tangentChain', '0'); } catch { /* */ }
    const own = [{ faces: ['T', 'P'], at: [7, 0, 0] }];
    const more = [...own, { faces: ['T', 'Q'], at: [8, 0, 0] }];
    const asked: Wire[] = [];
    const m = mount({ type: 'fillet', id: 'F7', radius: 1, edges: own }, { options: (a: never) => optionsFor(a, null, { closeWithLine() {}, joinGaps() {}, asSurface() {}, chainEdges: async (eff) => { asked.push(eff); return more; } }) });
    expect(m.box('tangentChain').checked).toBe(false);
    fireEvent.click(m.box('tangentChain'));
    await new Promise((r) => setTimeout(r, 0));
    expect(asked.at(-1)).toMatchObject({ id: 'F7', edges: own });
    expect(m.drafts.at(-1)).toMatchObject({ edges: more });
    expect(tangentChainOn()).toBe(true);
    m.rerender(<FeatureEditor feature={{ type: 'fillet', id: 'F7', radius: 1, edges: more }} onDraft={(d) => m.drafts.push(d)} onConfirm={() => {}} onCancel={() => {}} options={(a: never) => optionsFor(a, null, { closeWithLine() {}, joinGaps() {}, asSurface() {}, chainEdges: async () => null })} />);
    fireEvent.click(m.box('tangentChain'));
    expect(m.drafts.at(-1)).toMatchObject({ edges: own });
  });
  it('chamfer has it too; an edge list of unknown origin is left alone', () => {
    const m = mount({ type: 'chamfer', id: 'F4', chamferType: 'equal', distance: 1, edges: [{ faces: ['X', 'Y'], at: [9, 9, 9] }] });
    expect(m.q('tangentChain')).not.toBeNull();
    const before = m.drafts.length;
    fireEvent.click(m.box('tangentChain'));
    expect(m.drafts.slice(before).some((d) => 'edges' in d)).toBe(false);
    fireEvent.click(m.box('tangentChain'));
  });
});

describe('the editors of the body features', () => {
  const COMBINE = { type: 'combine', id: 'F6', op: 'cut', target: { body: 'Block' }, tools: [{ body: 'Peg' }, { face: 'F4.C0' }], keepTools: true };
  it('combine: Join, Cut, Intersect and Split (Cut chosen), the bodies in words, and keep tools', () => {
    const m = mount(COMBINE);
    const seg = [...m.q('op')!.querySelectorAll('button')];
    expect(seg.map((b) => b.textContent)).toEqual(['Join', 'Cut', 'Intersect', 'Split', 'Exclude', 'Divide']);
    expect(seg.find((b) => b.getAttribute('aria-checked') === 'true')!.textContent).toBe('Cut');
    expect((m.q('target')!.querySelector('input') as HTMLInputElement).value).toBe('Block');
    expect((m.q('tools')!.querySelector('input') as HTMLInputElement).value).toBe('Peg, the body with face F4.C0');
    expect(m.box('keepTools').checked).toBe(true);
    fireEvent.click(seg[0]);
    expect(m.drafts.at(-1)).toMatchObject({ op: 'union' });
    fireEvent.click(seg[3]);
    expect(m.drafts.at(-1)).toMatchObject({ op: 'split' });
    fireEvent.click(m.box('keepTools'));
    expect(m.drafts.at(-1)).toMatchObject({ keepTools: null });
    // Divide always uses up its tools: choosing it clears keepTools; its pieces are three checkboxes
    fireEvent.click(seg[5]);
    expect(m.drafts.at(-1)).toMatchObject({ op: 'divide', keepTools: null });
  });
  it('combine Divide: no keep-tools box, three piece boxes that write pieces', () => {
    const m = mount({ type: 'combine', id: 'F6', op: 'divide', target: { body: 'A' }, tools: [{ body: 'B' }] });
    expect(m.q('keepTools')).toBeNull();
    expect(m.box('pieces.inside').checked).toBe(true);
    fireEvent.click(m.box('pieces.tool'));
    expect(m.drafts.at(-1)).toMatchObject({ pieces: ['outside', 'inside'] });
  });
  it('move or copy: the bodies, how far, and a copy with its name', () => {
    const m = mount({ type: 'moveBody', id: 'F7', bodies: [{ body: 'Battery' }], translate: [0, 0, 5], rotate: { axis: [0, 1, 0], origin: [0, 0, 0], angle: 90 }, copy: true, body: 'Case' });
    expect((m.q('bodies')!.querySelector('input') as HTMLInputElement).value).toBe('Battery');
    expect(['translate.0', 'translate.1', 'translate.2'].map((k) => m.num(k).value)).toEqual(['0', '0', '5']);   // typed X, Y, Z
    expect((m.q('rotate')!.querySelector('input') as HTMLInputElement).value).toBe('turned 90° about (0, 1, 0)');
    fireEvent.input(m.num('translate.0'), { target: { value: '600' } }); fireEvent.change(m.num('translate.0'), { target: { value: '600' } }); fireEvent.blur(m.num('translate.0'));
    expect(m.drafts.at(-1)).toMatchObject({ translate: [600, 0, 5] });   // one axis changes, the other two stay
    expect(m.box('copy').checked).toBe(true);
    expect((m.q('body')!.querySelector('input') as HTMLInputElement).value).toBe('Case');
    fireEvent.click(m.box('copy'));
    expect(m.drafts.at(-1)).toMatchObject({ copy: null, body: null });
    const n = mount({ type: 'moveBody', id: 'F7', bodies: [{ body: 'Battery' }], translate: [1, 0, 0] });
    expect(n.q('body')).toBeNull();
    fireEvent.click(n.box('copy'));
    expect(n.drafts.at(-1)).toMatchObject({ copy: true, body: 'Body 1' });
  });
  it('sphere: radius and centre as numbers, and the operation with a body name for a new body', () => {
    const m = mount({ type: 'sphere', id: 'F9', op: 'newBody', body: 'Ball', center: [1, 2, 3], radius: 5 });
    expect((m.q('radius')!.querySelector('input') as HTMLInputElement).value).toBe('5');
    expect([0, 1, 2].map((i) => (m.q(`center.${i}`)!.querySelector('input') as HTMLInputElement).value)).toEqual(['1', '2', '3']);
    expect((m.q('body')!.querySelector('input') as HTMLInputElement).value).toBe('Ball');
    const y = m.q('center.1')!.querySelector('input') as HTMLInputElement;
    fireEvent.input(y, { target: { value: '7' } }); fireEvent.change(y, { target: { value: '7' } });
    expect(m.drafts.at(-1)).toMatchObject({ center: [1, 7, 3] });
  });
  it('scale: one factor, or one per axis; about the centre of mass, the origin or a point', () => {
    const m = mount({ type: 'scale', id: 'F5', factor: 2 });
    expect((m.q('factor')!.querySelector('input') as HTMLInputElement).value).toBe('2');
    expect((m.q('bodies')!.querySelector('input') as HTMLInputElement).value).toBe('The whole part');
    expect(m.box('uniform').checked).toBe(true);
    fireEvent.click(m.box('uniform'));
    expect(m.drafts.at(-1)).toMatchObject({ factor: [2, 2, 2], factors: null });
    const n = mount({ type: 'scale', id: 'F5', factor: [1, 3, 1], at: [0, 5, 0], bodies: [{ body: 'Arm' }] });
    expect(n.box('uniform').checked).toBe(false);
    expect([0, 1, 2].map((i) => (n.q(`factor.${i}`)!.querySelector('input') as HTMLInputElement).value)).toEqual(['1', '3', '1']);
    expect((n.q('at')!.querySelector('input') as HTMLInputElement).value).toBe('0, 5, 0');
    expect((n.q('bodies')!.querySelector('input') as HTMLInputElement).value).toBe('Arm');
    const y = n.q('factor.1')!.querySelector('input') as HTMLInputElement;
    fireEvent.input(y, { target: { value: '4' } }); fireEvent.change(y, { target: { value: '4' } });
    expect(n.drafts.at(-1)).toMatchObject({ factor: [1, 4, 1] });
  });
  it('delete or keep: the bodies in words next to the mode', () => {
    const m = mount({ type: 'deleteBody', id: 'F8', mode: 'delete', bodies: [{ body: 'Peg' }, { lump: 0 }] });
    expect((m.q('bodies')!.querySelector('input') as HTMLInputElement).value).toBe('Peg, body 1');
    expect(m.q('mode')).not.toBeNull();
  });
});


describe('extrude target body', () => {
  const doc = { features: [{ type: 'importStep', id: 'F1', body: 'Original (STEP)' }, { type: 'extrude', id: 'F3', op: 'newBody', body: 'History' }, { type: 'extrude', id: 'F5', op: 'add' }] } as never;
  const withDoc = (feature: Wire) => mount(feature, { options: (a: never) => optionsFor(a, doc) });
  it('Add and Cut offer Automatic and the named bodies of the part; the choice is written as {body: name}', () => {
    const m = withDoc({ type: 'extrude', id: 'F5', op: 'add', sketch: 'F4', end: 'blind', depth: 5 });
    expect(m.texts(m.sel('target'))).toEqual(['Automatic (every body the shape reaches)', 'Original (STEP)', 'History']);
    fireEvent.change(m.sel('target'), { target: { value: 'History' } });
    expect(m.drafts.at(-1)).toMatchObject({ target: { body: 'History' } });
    fireEvent.change(m.sel('target'), { target: { value: '' } });
    expect(m.drafts.at(-1)).toMatchObject({ target: null });
  });
  it('is not offered for a new body, for a revolve, or when the part names no body', () => {
    const nb = withDoc({ type: 'extrude', id: 'F5', op: 'newBody', body: 'B', sketch: 'F4', end: 'blind', depth: 5 });
    expect(nb.q('target')).toBeNull();
    const none = mount({ type: 'extrude', id: 'F5', op: 'cut', sketch: 'F4', end: 'blind', depth: 5 });
    expect(none.q('target')).toBeNull();
  });
  it('choosing New body drops the target', () => {
    const m = withDoc({ type: 'extrude', id: 'F5', op: 'cut', sketch: 'F4', end: 'blind', depth: 5, target: { body: 'History' } });
    const newBtn = [...m.container.querySelectorAll('[data-path="op"] button')].find((b) => b.textContent === 'New') as HTMLElement;
    fireEvent.click(newBtn);
    expect(m.drafts.at(-1)).toMatchObject({ op: 'newBody', target: null });
  });
});

describe('extrude intersect', () => {
  const doc = { features: [{ type: 'importStep', id: 'F1', body: 'Original (STEP)' }, { type: 'extrude', id: 'F3', op: 'newBody', body: 'History' }] } as never;
  const withDoc = (feature: Wire) => mount(feature, { options: (a: never) => optionsFor(a, doc) });
  const pressed = (m: ReturnType<typeof mount>) => [...m.q('op')!.querySelectorAll('button')].find((b) => b.getAttribute('aria-checked') === 'true')?.textContent;
  const opBtn = (m: ReturnType<typeof withDoc>, text: string) => [...m.container.querySelectorAll('[data-path="op"] button')].find((b) => b.textContent === text) as HTMLElement | undefined;
  it('the Operation control offers Intersect next to New body, Add and Cut, and choosing it writes op intersect with no body name', () => {
    const m = withDoc({ type: 'extrude', id: 'F5', op: 'add', sketch: 'F4', end: 'blind', depth: 5 });
    expect([...m.container.querySelectorAll('[data-path="op"] button')].map((b) => b.textContent)).toEqual(['New', 'Add', 'Cut', 'Intersect']);
    fireEvent.click(opBtn(m, 'Intersect')!);
    expect(m.drafts.at(-1)).toMatchObject({ op: 'intersect', body: null });
  });
  it('an intersect shows Intersect with the named bodies (Add shows Target body, Cut shows Cut from); the choice is written as a target list', () => {
    const m = withDoc({ type: 'extrude', id: 'F5', op: 'intersect', sketch: 'F4', end: 'blind', depth: 5 });
    expect(pressed(m)).toBe('Intersect');
    const grp = m.container.querySelector('[data-path="target"]')!;
    expect(grp.textContent).toContain('Intersect with');
    expect(grp.textContent).toContain('History');
    fireEvent.click(grp.querySelector('[data-path="target.History"] input, input[name="target.History"]') as HTMLElement);
    expect(m.drafts.at(-1)).toMatchObject({ target: [{ body: 'History' }] });
  });
  it('the alias common reads as Intersect', () => {
    const m = withDoc({ type: 'extrude', id: 'F5', op: 'common', sketch: 'F4', end: 'blind', depth: 5 });
    expect(pressed(m)).toBe('Intersect');
    expect(m.container.querySelector('[data-path="target"]')!.textContent).toContain('Intersect with');
  });
});

describe('revolve axis in words', () => {
  const doc = { features: [{ type: 'sketch', id: 'F1', points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 0, y: 9 }, { id: 'c', x: 4, y: 0 }], entities: [{ id: 'e14', type: 'line', p1: 'a', p2: 'b', construction: true }, { id: 'e15', type: 'line', p1: 'a', p2: 'c' }] }] } as never;
  const REV = { type: 'revolve', id: 'F2', op: 'add', sketch: 'F1', axis: 'e14', end: 'blind', angle: 360 };
  it('shows the sketch vertical axis, not the id, and lists the sketch lines', () => {
    const m = mount(REV, { options: (a: never) => optionsFor(a, doc) });
    expect(m.container.querySelectorAll('[data-path="axis"]').length).toBe(1);
    expect(m.texts(m.sel('axis'))).toEqual(['Sketch vertical axis', 'Sketch horizontal axis (profile edge)']);
    expect(m.sel('axis').value).toBe('e14');
    expect(m.container.textContent).not.toContain('e14');
    fireEvent.change(m.sel('axis'), { target: { value: 'e15' } });
    expect(m.drafts.at(-1)).toEqual({ axis: 'e15' });
  });
});

describe('split and lip joint options', () => {
  const SPLIT = { type: 'split', id: 'F4', plane: { kind: 'std', id: 'front' }, offset: 5, names: ['Base', 'Lid'] };
  it('split: plane, offset, flip, the two names and which half to keep', () => {
    const m = mount(SPLIT);
    fireEvent.click(m.q('planeChoice')!.querySelector('[aria-haspopup]')!);
    const planes = () => [...document.querySelectorAll('[role="option"]')] as HTMLElement[];
    expect(planes().map((o) => o.textContent)).toEqual(['Front Plane', 'Top Plane', 'Right Plane']);
    expect(m.num('offset').value).toBe('5');
    expect((m.q('names.0')!.querySelector('input') as HTMLInputElement).value).toBe('Base');
    fireEvent.click(planes()[1]!);
    expect(m.drafts.at(-1)).toMatchObject({ plane: { kind: 'std', id: 'top' } });
    fireEvent.change(m.sel('keep'), { target: { value: 'above' } });
    expect(m.drafts.at(-1)).toMatchObject({ keep: 'above' });
    fireEvent.change(m.q('names.1')!.querySelector('input')!, { target: { value: 'Cover' } });
    expect(m.drafts.at(-1)).toMatchObject({ names: ['Base', 'Cover'] });
    // Swap the sides keeps the plane where it is: the kernel measures the offset along the turned normal, so the offset changes sign with it
    fireEvent.click(m.box('flip'));
    expect(m.drafts.at(-1)).toMatchObject({ flip: true, offset: -5 });
    fireEvent.click(m.box('flip'));
    expect(m.drafts.at(-1)).toMatchObject({ flip: null, offset: 5 });
    expect(m.q('target')).toBeNull();    // one body: nothing to choose
  });
  it('lip joint: height, width as a fraction or in mm, centred or inset, clearance, tongue side', () => {
    const m = mount({ type: 'lipJoint', id: 'F4', plane: { kind: 'std', id: 'front' }, height: 1.5, widthRatio: 0.5, clearance: 0.2, names: ['Base', 'Lid'] });
    expect(m.num('height').value).toBe('1.5');
    expect(m.num('widthRatio').value).toBe('0.5');
    expect(m.q('width')).toBeNull();
    expect(m.q('inset')).toBeNull();     // centred by default
    expect(m.num('clearance').value).toBe('0.2');
    fireEvent.change(m.sel('widthMode'), { target: { value: 'mm' } });
    expect(m.drafts.at(-1)).toMatchObject({ width: 1, widthRatio: null });
    expect(m.q('width')).not.toBeNull();
    fireEvent.click(m.box('centred'));
    expect(m.drafts.at(-1)).toMatchObject({ inset: 0.5 });
    expect(m.q('inset')).not.toBeNull();
    fireEvent.change(m.sel('tongue'), { target: { value: 'above' } });
    expect(m.drafts.at(-1)).toMatchObject({ tongue: 'above' });
    fireEvent.change(m.num('clearance'), { target: { value: '0.3' } });
    expect(m.drafts.at(-1)).toMatchObject({ clearance: 0.3 });
  });
  it('lip joint: the two names are shown from the document and written back as a pair (names: [below, above])', () => {
    const m = mount({ type: 'lipJoint', id: 'F4', plane: { kind: 'std', id: 'front' }, height: 1.5, widthRatio: 0.5, names: ['Base', 'Lid'] });
    const inp = (i: number) => m.q(`names.${i}`)!.querySelector('input') as HTMLInputElement;
    expect([inp(0).value, inp(1).value]).toEqual(['Base', 'Lid']);
    fireEvent.change(inp(0), { target: { value: ' Bottom ' } });
    expect(m.drafts.at(-1)).toMatchObject({ names: ['Bottom', 'Lid'] });
    fireEvent.change(inp(1), { target: { value: 'Top' } });
    expect(m.drafts.at(-1)).toMatchObject({ names: ['Bottom', 'Top'] });
    // a feature without names shows empty fields; typing one name writes the pair with the other blank (the kernel rejects that, the form says so)
    const bare = mount({ type: 'split', id: 'F5', plane: { kind: 'std', id: 'front' } });
    fireEvent.change(bare.q('names.0')!.querySelector('input')!, { target: { value: 'Base' } });
    expect(bare.drafts.at(-1)).toMatchObject({ names: ['Base', ''] });
  });
  it('a cut after a lip joint can be aimed at one half: the Cut from list names Base and Lid', () => {
    const CUT = { type: 'extrude', id: 'F5', op: 'cut', sketch: 'F4s', end: 'blind', depth: 3 };
    const doc = { format: 'ck-part', version: 1, features: [
      { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1' },
      { type: 'lipJoint', id: 'F4', plane: { kind: 'std', id: 'front' }, height: 1.5, names: ['Base', 'Lid'] },
      CUT,
    ] } as never;
    const m = mount(CUT, { options: (a) => optionsFor(a, doc) });
    expect(m.box('target.all').checked).toBe(true);
    fireEvent.click(m.box('target.Lid'));
    expect(m.drafts.at(-1)).toMatchObject({ target: [{ body: 'Lid' }] });
    expect(m.q('target.Base')).not.toBeNull();
  });
  it('the plane is one control: the list with Pick beside it (no second, generic Plane field)', () => {
    const m = mount(SPLIT);
    expect(m.q('plane')).toBeNull();
    const pick = m.q('planeChoice')!.querySelector('button.fedit-pick') as HTMLButtonElement;
    fireEvent.click(pick);
    expect(m.picks).toEqual(['plane']);
  });
});

describe('frozen-pose reattach controls in FeatureOptions', () => {
  const FR = { o: [0, 10, 0], x: [1, 0, 0], y: [0, 0, -1], z: [0, 1, 0] };
  it('detached plane offers reattach (clearing frozenFrame) and Make independent (fixed frame)', () => {
    const m = mount({ type: 'plane', id: 'P1', mode: 'offset', base: { kind: 'face', id: 'F2.C1' }, offset: 5, frozenFrame: FR });
    expect(m.container.querySelector('[data-note="detached"]')).not.toBeNull();
    fireEvent.click(m.container.querySelector('[data-act="make-independent"]')!);
    expect(m.drafts.at(-1)).toMatchObject({ mode: 'frame', origin: FR.o, xDir: FR.x, yDir: FR.y, base: null, frozenFrame: null });
  });
  it('detached sketch shows reattach plane selector and clears frozenFrame on change', () => {
    const m = mount({ type: 'sketch', id: 'F3', plane: { kind: 'face', id: 'F2.C1' }, frozenFrame: FR });
    expect(m.container.querySelector('[data-note="detached"]')).not.toBeNull();
    fireEvent.change(m.sel('plane'), { target: { value: 'std:top' } });
    expect(m.drafts.at(-1)).toMatchObject({ plane: { kind: 'std', id: 'top' }, frozenFrame: null });
  });
  it('ConnectorOptions edits anchor, offset, flip, rotateZ presets, and detached frozenFrame reattach / make-independent', () => {
    const m = mount({ type: 'connector', id: 'C1', anchor: { kind: 'face', id: 'F2.C1' }, offset: [1, 2, 3], flip: false, rotateZ: 0 });
    fireEvent.click(m.box('flip'));
    expect(m.drafts.at(-1)).toMatchObject({ flip: true });
    fireEvent.click(m.container.querySelector('button[data-rotate-z="90"]')!);
    expect(m.drafts.at(-1)).toMatchObject({ rotateZ: 90 });
    fireEvent.click(m.container.querySelector('button[data-rotate-z="0"]')!);
    expect(m.drafts.at(-1)).toMatchObject({ rotateZ: null });
    fireEvent.change(m.sel('anchor'), { target: { value: 'std:top' } });
    expect(m.drafts.at(-1)).toMatchObject({ anchor: { kind: 'std', id: 'top' } });
    cleanup();

    const m2 = mount({ type: 'connector', id: 'C2', anchor: { kind: 'face', id: 'F99.C1' }, frozenFrame: FR });
    expect(m2.container.querySelector('[data-note="detached"]')).not.toBeNull();
    fireEvent.click(m2.container.querySelector('[data-act="make-independent"]')!);
    expect(m2.drafts.at(-1)).toMatchObject({ anchor: { kind: 'frame', origin: FR.o, xDir: FR.x, yDir: FR.y }, frozenFrame: null });
  });
});

describe('wrap: what the kernel builds (audit)', () => {
  it('Project curve with the Wrap method does not offer Keep exact or the projection direction', () => {
    const proj = mount({ type: 'projectCurve', id: 'F5', sketch: 'F1', faces: ['F2.C1'], method: 'project' });
    expect(proj.q('procedural')).not.toBeNull();
    expect(proj.q('direction')).not.toBeNull();
    cleanup();
    const wrap = mount({ type: 'projectCurve', id: 'F5', sketch: 'F1', faces: ['F2.C1'], method: 'wrap', alongAxis: 0, around: 0, rotation: 0, flip: false });
    expect(wrap.q('procedural')).toBeNull();
    expect(wrap.q('direction')).toBeNull();
    expect(wrap.q('source')).not.toBeNull();
  });
  it('the Wrap feature lists Automatic and Wrap, not the unbuilt Project method; a file that holds Project keeps it listed', () => {
    const m = mount({ type: 'wrap', id: 'F6', sketch: 'F1', faces: ['F2.C1'], method: 'auto', op: 'add', depth: 1 });
    expect(m.texts(m.sel('method'))).toEqual(['Automatic', 'Wrap (keep lengths)']);
    cleanup();
    const old = mount({ type: 'wrap', id: 'F6', sketch: 'F1', faces: ['F2.C1'], method: 'project', op: 'add', depth: 1 });
    expect(old.texts(old.sel('method'))).toContain('Project');
  });
});

describe('free-text Mode boxes the kernel cannot take (audit)', () => {
  it('Delete face: the mode is a choice of what the kernel does (Leave open, Heal), and no edge picker the kernel never reads', () => {
    const m = mount({ type: 'deleteFace', id: 'F4', faces: ['F2.C1'], mode: 'delete', edges: [] });
    expect([...m.container.querySelectorAll('[data-path="mode"] button')].map((b) => b.textContent)).toEqual(['Leave open', 'Heal the gap']);
    fireEvent.click(m.container.querySelector('[data-path="mode"] [data-value="heal"]')!);
    expect(m.drafts.at(-1)).toMatchObject({ mode: 'heal' });
    expect(m.q('edges')).toBeNull();
  });
  it('Press Pull Offset: no one-entry Mode list (the form has the distance); a translate a file holds stays visible', () => {
    const m = mount({ type: 'moveFace', id: 'F4', faces: ['F2.C1'], mode: 'offset', distance: 2 });
    expect(m.q('mode')).toBeNull();
    expect(m.num('distance').value).toBe('2');
    cleanup();
    const t = mount({ type: 'moveFace', id: 'F4', faces: ['F2.C1'], mode: 'translate', translate: [1, 0, 0] });
    expect(t.texts(t.sel('mode'))).toContain('Translate');
  });
});

describe('surface extrude and revolve end conditions (audit)', () => {
  it('offer Blind and Mid plane only: the other ends silently build the Blind result', () => {
    for (const type of ['surfaceExtrude', 'surfaceRevolve']) {
      const m = mount({ type, id: 'F4', sketch: 'F1', end: 'blind', depth: 5, angle: 360 });
      expect(m.texts(m.sel('end'))).toEqual(['Blind', 'Mid plane']);
      cleanup();
    }
  });
});

describe('reference plane modes (the kernel reads: offset: base+offset+flip; angle: base+axis+angle+flip; perpendicular: base+axis+flip; mid: base+second plane)', () => {
  const lineSketch = { type: 'sketch', id: 'SL', name: 'Line sketch', plane: { kind: 'std', id: 'front' }, points: [{ id: 'a', x: 0, y: 40 }, { id: 'b', x: 50, y: 40 }], entities: [{ id: 'l1', type: 'line', p1: 'a', p2: 'b' }, { id: 'c1', type: 'circle', c: 'a', r: 5 }], constraints: [] };
  const AX = { type: 'axis', id: 'AX1', name: 'Hinge', refs: [] };
  const doc = { features: [lineSketch, AX] } as never;
  const mountPlane = (f: Wire) => mount({ type: 'plane', id: 'P9', base: { kind: 'std', id: 'top' }, ...f }, { options: (a: never) => optionsFor(a, doc) });
  const has = (m: ReturnType<typeof mount>, ...paths: string[]) => paths.map((p) => m.container.querySelector(`[data-path="${p}"]`) !== null);

  it('lists Offset, Angle, Perpendicular and Midplane as modes', () => {
    const m = mountPlane({ mode: 'offset', offset: 10 });
    expect(m.texts(m.sel('mode'))).toEqual(['Offset', 'Angle', 'Perpendicular', 'Midplane']);
  });
  it('Offset shows the offset and flip, and nothing of the other modes', () => {
    const m = mountPlane({ mode: 'offset', offset: 10 });
    expect(has(m, 'base', 'offset', 'flip', 'axis', 'angle', 'base2')).toEqual([true, true, true, false, false, false]);
    expect(m.container.querySelectorAll('[data-path="offset"]').length).toBe(1);
  });
  it('Angle shows the axis, the angle, the offset and flip (the kernel moves the tilted plane along its normal by the offset)', () => {
    const m = mountPlane({ mode: 'angle', axis: { kind: 'axis', axis: 'x' }, angle: 30 });
    expect(has(m, 'base', 'axis', 'angle', 'flip', 'offset', 'base2')).toEqual([true, true, true, true, true, false]);
    expect(m.texts(m.sel('axis'))).toEqual(['X axis', 'Y axis', 'Z axis', 'Line sketch: Line, horizontal at y = 40', 'Hinge']);
    expect(m.sel('axis').value).toBe('axis:x');
    expect(m.num('angle').value).toBe('30');
  });
  it('a Midplane with no second plane shows a prompt, not Front Plane; choosing one writes it', () => {
    const m = mountPlane({ mode: 'mid', base: { kind: 'std', id: 'top' } });
    expect(m.sel('base2').value).toBe('');
    expect(m.texts(m.sel('base2'))[0]).toBe('Choose the second plane...');
    fireEvent.change(m.sel('base2'), { target: { value: 'std:front' } });
    expect(m.drafts.at(-1)).toMatchObject({ base2: { kind: 'std', id: 'front' } });
  });
  it('a Midplane with no second plane says what is missing under the field', () => {
    const m = mountPlane({ mode: 'mid', base: { kind: 'std', id: 'top' } });
    const note = m.container.querySelector('[data-testid="plane-base2-missing"]');
    expect(note!.textContent).toBe('A midplane needs two planes, and the second one is not chosen. Choose the second plane.');
    const done = mountPlane({ mode: 'mid', base: { kind: 'std', id: 'top' }, base2: { kind: 'std', id: 'front' } });
    expect(done.container.querySelector('[data-testid="plane-base2-missing"]')).toBeNull();
  });
  it('Perpendicular shows the axis and flip, no angle or offset', () => {
    const m = mountPlane({ mode: 'perpendicular', axis: { kind: 'axis', axis: 'y' } });
    expect(has(m, 'axis', 'flip', 'angle', 'offset', 'base2')).toEqual([true, true, false, false, false]);
  });
  it('Midplane shows the second plane and no offset, flip or axis', () => {
    const m = mountPlane({ mode: 'mid', base2: { kind: 'std', id: 'front' } });
    expect(has(m, 'base2', 'offset', 'flip', 'axis', 'angle')).toEqual([true, false, false, false, false]);
    expect(m.sel('base2').value).toBe('std:front');
  });
  it('choosing an axis, an angle or a second plane puts it in the draft as the kernel reads it', () => {
    const a = mountPlane({ mode: 'angle', axis: { kind: 'axis', axis: 'x' }, angle: 30 });
    fireEvent.change(a.sel('axis'), { target: { value: 'sketchLine:SL:l1' } });
    expect(a.drafts.at(-1)).toMatchObject({ axis: { kind: 'sketchLine', sketch: 'SL', entity: 'l1' } });
    fireEvent.change(a.sel('axis'), { target: { value: 'feature:AX1' } });
    expect(a.drafts.at(-1)).toMatchObject({ axis: { kind: 'feature', id: 'AX1' } });
    cleanup();
    const m = mountPlane({ mode: 'mid', base2: { kind: 'std', id: 'front' } });
    fireEvent.change(m.sel('base2'), { target: { value: 'std:right' } });
    expect(m.drafts.at(-1)).toMatchObject({ base2: { kind: 'std', id: 'right' } });
  });
  it('switching Mode brings what the mode needs: Angle an axis and 30 degrees, Perpendicular an axis, Midplane a second plane that is not the base', () => {
    const a = mountPlane({ mode: 'offset', offset: 10 });
    fireEvent.change(a.sel('mode'), { target: { value: 'angle' } });
    expect(a.drafts.at(-1)).toMatchObject({ mode: 'angle', axis: { kind: 'axis', axis: 'x' }, angle: 30 });
    cleanup();
    const p = mountPlane({ mode: 'offset', offset: 10 });
    fireEvent.change(p.sel('mode'), { target: { value: 'perpendicular' } });
    expect(p.drafts.at(-1)).toMatchObject({ mode: 'perpendicular', axis: { kind: 'axis', axis: 'x' } });
    expect(p.drafts.at(-1)).not.toHaveProperty('angle');
    cleanup();
    const m = mountPlane({ mode: 'offset', offset: 10 });
    fireEvent.change(m.sel('mode'), { target: { value: 'mid' } });
    expect(m.drafts.at(-1)).toMatchObject({ mode: 'mid', base2: { kind: 'std', id: 'front' } });
    cleanup();
    const keep = mountPlane({ mode: 'offset', axis: { kind: 'axis', axis: 'y' }, angle: 10 });
    fireEvent.change(keep.sel('mode'), { target: { value: 'angle' } });
    expect(keep.drafts.at(-1)).toEqual({ mode: 'angle' });   // what is set is kept: the draft changes only the mode
  });
});

describe('extend options: the shape', () => {
  const EXTEND = { type: 'extend', id: 'F3', edges: [{ kind: 'edge', id: 'F2.E1' }], distance: 5, shape: 'same' };
  it('offers same, straight and mirrored; soft is withheld', () => {
    const m = mount(EXTEND);
    expect(m.q('distance')).not.toBeNull();
    const sel = m.q('shape')!.querySelector('select') as HTMLSelectElement;
    expect(Array.from(sel.options).map((o) => o.value)).toEqual(['same', 'linear', 'reflective']);
    expect(m.container.textContent).not.toMatch(/Mirrored, smooth/);
  });
  it('choosing a shape writes it; choosing Same as the surface clears it', () => {
    const m = mount(EXTEND);
    fireEvent.change(m.q('shape')!.querySelector('select')!, { target: { value: 'linear' } });
    expect(m.drafts.at(-1)).toEqual({ shape: 'linear' });
    const n = mount({ ...EXTEND, shape: 'reflective' });
    fireEvent.change(n.q('shape')!.querySelector('select')!, { target: { value: 'same' } });
    expect(n.drafts.at(-1)).toEqual({ shape: null });
  });
  it('a feature saved with shape soft opens showing it and keeps the shape when the distance changes', () => {
    const m = mount({ ...EXTEND, shape: 'soft' });
    expect(m.q('shape')!.querySelector('select')!.value).toBe('soft');
    expect(m.num('distance').value).toBe('5');
    fireEvent.input(m.num('distance'), { target: { value: '8' } });
    expect(m.drafts.at(-1)).toEqual({ distance: 8 });   // a patch of the distance only: the saved shape is left as it was
  });
});

describe('fillet options: two distances', () => {
  it('Swap the two faces exchanges the distances; equal ones have nothing to swap', () => {
    const m = mount({ type: 'fillet', id: 'F3', radius: 2, filletType: 'distances', distance: 2, distance2: 5, edges: [] });
    expect(m.q('profile')).toBeNull();   // two distances build a circular-section round only
    fireEvent.click(m.container.querySelector('[data-act="swap-distances"]')!);
    expect(m.drafts.at(-1)).toMatchObject({ distance: 5, distance2: 2 });
    cleanup();
    const e = mount({ type: 'fillet', id: 'F3', radius: 2, filletType: 'distances', distance: 3, distance2: 3, edges: [] });
    expect((e.container.querySelector('[data-act="swap-distances"]') as HTMLButtonElement).disabled).toBe(true);
  });
  it('the chamfer total says chamfered, not rounded', () => {
    const m = mount({ type: 'chamfer', id: 'F3', chamferType: 'angle', distance: 2, angle: 30, edges: [{ faces: ['a', 'b'], at: [0, 0, 0] }] });
    expect(m.q('roundTotal')!.textContent).toBe('1 edge will be chamfered');
    expect(m.q('distance')!.textContent).toContain('Distance');
    expect(m.q('distance')!.textContent).not.toContain('Distance 1');   // one distance with an angle: no "1"
  });
});

describe('fillet options: radius points', () => {
  const VAR = { type: 'fillet', id: 'F4', filletType: 'variable', radii: [1, 3], edges: [{ faces: ['F2.S.a', 'F2.S.b'], at: [0, 0, 0] }] };
  it('shows the points of a saved feature, adds one, edits one and removes one', () => {
    const m = mount({ ...VAR, points: [{ at: 0.4, radius: 2 }] });
    expect(m.q('points.0.at')!.querySelector('input')!.value).toBe('0.4');
    expect(m.q('points.0.radius')!.querySelector('input')!.value).toBe('2');
    fireEvent.click(m.container.querySelector('[data-act="add-point"]')!);
    expect((m.drafts.at(-1) as { points: Array<{ at: number }> }).points.map((p) => p.at)).toEqual([0.4, 0.7]);   // the widest gap is 0.4 to the far end
    fireEvent.input(m.q('points.0.radius')!.querySelector('input')!, { target: { value: '2.5' } });
    expect(m.drafts.at(-1)).toEqual({ points: [{ at: 0.4, radius: 2.5 }, { at: 0.7, radius: 2.5 }] });
    fireEvent.click(m.container.querySelector('[data-act="remove-point"]')!);
    expect(m.drafts.at(-1)).toEqual({ points: [{ at: 0.7, radius: 2.5 }] });
  });
  it('shows no points table for a constant radius', () => {
    const m = mount({ ...VAR, filletType: null, radii: null, radius: 2 });
    expect(m.q('points')).toBeNull();
  });
});

describe('dome and held-edge options', () => {
  const DOME = { type: 'dome', id: 'F3', face: 'F2.C1', height: 4 };
  const EDGE = { faces: ['F2.C1', 'F2.S.e1'], at: [10, 0, 5] };
  const mountWith = async (feature: Wire, actions: Record<string, unknown>) => {
    const drafts: Wire[] = [];
    const r = render(<FeatureEditor feature={feature} onDraft={(d) => drafts.push(d)} onConfirm={() => {}} onCancel={() => {}} options={(a) => optionsFor(a, null, actions as never)} />);
    await new Promise((res) => setTimeout(res, 600));
    const q = (path: string) => r.container.querySelector(`[data-path="${path}"]`) as HTMLElement | null;
    const shapes = () => [...q('domeShape')!.querySelectorAll('option')].map((o) => o.textContent);
    const pick = (v: string) => fireEvent.change(q('domeShape')!.querySelector('select')!, { target: { value: v } });
    return { ...r, drafts, q, shapes, pick };
  };
  it('a round face offers the spherical cap or elliptical, and no option the kernel would ignore', async () => {
    const m = await mountWith(DOME, { roundFace: async () => true });
    expect(m.shapes()).toEqual(['Spherical cap', 'Elliptical']);
    expect(m.q('tangent')).toBeNull();
    expect(m.q('flip')).toBeNull();
    m.pick('elliptical');
    expect(m.drafts.at(-1)).toMatchObject({ elliptical: true });
  });
  it('another face offers automatic, elliptical or smooth, with tangent and reverse', async () => {
    const m = await mountWith(DOME, { roundFace: async () => false });
    expect(m.shapes()).toEqual(['Automatic', 'Elliptical', 'Smooth']);
    expect(m.q('tangent')).not.toBeNull();
    expect(m.q('flip')).not.toBeNull();
    m.pick('smooth');
    expect(m.drafts.at(-1)).toMatchObject({ elliptical: false });
  });
  it('elliptical hides tangent and reverse (the kernel ignores one and refuses the other), and clears reverse', async () => {
    const m = await mountWith({ ...DOME, flip: true }, { roundFace: async () => false });
    m.pick('elliptical');
    expect(m.drafts.at(-1)!.flip).toBeUndefined();
    expect(m.q('tangent')).toBeNull();
    expect(m.q('flip')).toBeNull();
  });
  it('says dish for a negative height or reverse, and cap for both together (they cancel)', async () => {
    const note = async (f: Wire) => { const m = await mountWith(f, { roundFace: async () => false }); const t = m.container.querySelector('[data-note="dome-kind"]')!.textContent; cleanup(); return t; };
    const cap = await note(DOME);
    const dish = await note({ ...DOME, flip: true });
    expect(dish).not.toBe(cap);
    expect(await note({ ...DOME, height: -4 })).toBe(dish);
    expect(await note({ ...DOME, height: -4, flip: true })).toBe(cap);
  });
  it('says why an elliptical dome cannot go down, and has a help text', async () => {
    const m = await mountWith({ ...DOME, height: -4, elliptical: true }, { roundFace: async () => true });
    expect(m.container.querySelector('[data-note="dome-kind"]')!.textContent).toBe('An elliptical dome only rises: use a height above 0, or another shape.');
    expect(m.container.querySelector('[data-section="dome"]')!.innerHTML).toContain('?');
  });
  it('holding the edge is offered only where the kernel reports a largest smooth radius (or it is already on)', async () => {
    const fillet = { type: 'fillet', id: 'F3', radius: 2, edges: [EDGE] };
    const yes = await mountWith(fillet, { blendOptions: async () => ({ largestSmoothRadius: 10, fillet: { circular: { ok: true } } }) });
    expect(yes.q('holdEdge')).not.toBeNull();
    expect(yes.container.textContent).toContain('10');
    fireEvent.click(yes.q('holdEdge')!.querySelector('input')!);
    expect(yes.drafts.at(-1)).toMatchObject({ holdEdge: true });
    cleanup();
    const no = await mountWith(fillet, { blendOptions: async () => ({ fillet: { circular: { ok: true } } }) });
    expect(no.q('holdEdge')).toBeNull();
    cleanup();
    const already = await mountWith({ ...fillet, holdEdge: true }, { blendOptions: async () => ({ fillet: { circular: { ok: true } } }) });
    expect(already.q('holdEdge')).not.toBeNull();
  });
});
