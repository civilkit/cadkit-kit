import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/preact';
import { FeaPanel, type FeaPanelProps } from './FeaPanel';
import { createFeaStore } from './feaStore';
import { BUILTIN_MATERIALS } from '../materials';
import { boxSurface, fakeRefusal, fakeResult, fakeRunner } from './fakeFea';

afterEach(cleanup);

const release = vi.fn();
function panel(answers: Parameters<typeof fakeRunner> = [], o: Partial<FeaPanelProps> = {}) {
  const fake = fakeRunner(...answers);
  const store = createFeaStore({ runner: fake.runner, surface: async () => boxSurface() });
  store.open();
  const props: FeaPanelProps = { store, materials: [...BUILTIN_MATERIALS], partMaterial: undefined, hasSolid: true, selected: [], onSelectedTaken: vi.fn(), takePicking: vi.fn(() => release), highlight: vi.fn(), show: vi.fn(), ...o };
  const r = render(<FeaPanel {...props} />);
  const update = () => r.rerender(<FeaPanel {...props} />);
  const click = async (el: Element) => { await act(async () => { fireEvent.click(el); await new Promise((res) => setTimeout(res, 0)); }); update(); };
  const pick = (target: string) => r.container.querySelector(`[data-pick="${target}"]`)!;
  return { r, store, props, fake, update, click, pick, run: () => click(r.getByTestId('fea-run')) };
}

describe('Stress panel', () => {
  it('works opened with nothing selected: pick buttons, a default material, automatic mesh', async () => {
    const p = panel();
    expect((p.r.getByLabelText('Material') as HTMLSelectElement).value).toBe('Mild steel');
    expect((p.r.getByLabelText('Element size') as HTMLInputElement).value).toBe('');
    await p.click(p.pick('support'));
    expect(p.props.takePicking).toHaveBeenCalled();
    expect(p.store.state.value.picking).toBe('support');
    p.store.pick(['left']); p.update();
    expect(p.r.getByText('Face left')).toBeTruthy();
    expect(p.props.highlight).toHaveBeenLastCalledWith(['left']);
  });
  it('takes faces already selected', async () => {
    const p = panel([], { selected: ['left'] });
    await p.click(p.pick('support'));
    expect(p.store.state.value.supports).toEqual(['left']);
    expect(p.props.onSelectedTaken).toHaveBeenCalled();
  });
  it('Run is off, with the reason, until there is something to run', async () => {
    const p = panel();
    const run = () => p.r.getByTestId('fea-run') as HTMLButtonElement;
    expect(run().disabled).toBe(true);
    expect(run().title).toContain('Nothing is held');
    p.store.pickFor('support', ['left']); p.store.pickFor(1, ['top']); p.update();
    expect(run().disabled).toBe(false);
    p.store.addLoad(); p.update();
    expect(run().disabled).toBe(true);
    expect(run().title).toContain('has no faces');
  });
  it('shows the result: peak values, legend, coloured mesh, and the support warning', async () => {
    const p = panel([fakeResult({ maxVonMises: { value: 100, node: 1, position: [10, 0, 0], faces: ['left'] } })]);
    p.store.pickFor('support', ['left']); p.store.pickFor(1, ['top']); p.update();
    await p.run();
    expect(p.r.getByTestId('fea-max-stress').textContent).toBe('100 MPa');
    expect(p.r.getByTestId('fea-max-disp').textContent).toBe('0.005 mm');
    expect(p.r.container.querySelector('[data-warn="support"]')).toBeTruthy();
    expect(p.r.container.querySelector('[data-help="fea.results"]')).toBeTruthy();
    expect(vi.mocked(p.props.show).mock.lastCall![0]!.colors.length).toBeGreaterThan(0);
    await p.click(p.r.getByRole('radio', { name: 'Displacement' }));
    expect(p.r.getByRole('img', { name: 'Displacement' }).textContent).toContain('mm');
    await p.click(p.r.getByRole('button', { name: 'Close' }));
    expect(p.props.show).toHaveBeenLastCalledWith(null);
    expect(p.r.queryByTestId('fea-panel')).toBeNull();
  });
  it('shows a refusal from the analysis with the faces it names', async () => {
    const p = panel([fakeRefusal('under_constrained', ['left'])]);
    p.store.pickFor('support', ['left']); p.store.pickFor(1, ['top']); p.update();
    await p.run();
    const alert = p.r.getByRole('alert');
    expect(alert.textContent).toContain('can still move');
    expect(alert.textContent).toContain('Face left');
  });
  it('cannot run without a solid', () => {
    const p = panel([], { hasSolid: false });
    expect((p.r.getByTestId('fea-run') as HTMLButtonElement).disabled).toBe(true);
    expect((p.r.getByTestId('fea-run') as HTMLButtonElement).title).toContain('no solid body');
  });
  it('own weight alone is a load, pulling down the up axis with the material\'s density', async () => {
    const p = panel([fakeResult()]);
    p.store.pickFor('support', ['bottom']); p.update();
    await p.click(p.r.getByLabelText('Own weight'));
    await p.run();
    expect(p.fake.calls[0]!.gravity).toEqual([0, 0, -9810]);
    expect(p.fake.calls[0]!.material.density).toBeCloseTo(7850e-12);
    expect(p.fake.calls[0]!.loads).toEqual([]);
  });
  it('a model shown Y up has its weight along -Y', async () => {
    const p = panel([fakeResult()], { up: 'y' });
    p.store.pickFor('support', ['bottom']); p.update();
    await p.click(p.r.getByLabelText('Own weight'));
    await p.run();
    expect(p.fake.calls[0]!.gravity).toEqual([0, -9810, 0]);
  });
  it('has no bare browser control, and every button is the app\'s', async () => {
    const p = panel();
    const bare = [...p.r.container.querySelectorAll('select, input:not([type="checkbox"])')].filter((c) => !(c.closest('.fedit') && (c.tagName === 'SELECT' || c.closest('.fedit-fld'))));
    expect(bare.map((c) => c.outerHTML.slice(0, 80))).toEqual([]);
    expect([...p.r.container.querySelectorAll('button')].filter((b) => !['btn', 'fedit-cancel', 'fedit-help-btn', 'expr-sign', 'expr-kb', 'expr-mkvar', 'fedit-seg-btn'].some((c) => b.classList.contains(c))).map((b) => b.textContent)).toEqual([]);
  });
  it('brings the result, or the refusal, into view', async () => {
    const seen: string[] = [];
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) { seen.push(this.getAttribute('data-testid') ?? this.getAttribute('data-code') ?? ''); };
    const p = panel([fakeRefusal('under_constrained'), fakeResult()]);
    p.store.pickFor('support', ['left']); p.store.pickFor(1, ['top']); p.update();
    await p.run();
    expect(seen.at(-1)).toBe('under_constrained');
    await p.run();
    expect(seen.at(-1)).toBe('fea-results');
  });
  it('takes over picking while a list is armed, and gives it back', async () => {
    release.mockClear();
    const p = panel();
    await p.click(p.pick('support'));
    expect(release).not.toHaveBeenCalled();
    await p.click(p.pick('support'));
    expect(release).toHaveBeenCalledTimes(1);
  });
  it('Esc ends picking first, then closes; the result is still there on reopening', async () => {
    const p = panel([fakeResult()]);
    p.store.pickFor('support', ['left']); p.store.pickFor(1, ['top']); p.update();
    await p.run();
    await p.click(p.pick('support'));
    await act(async () => { fireEvent.keyDown(window, { key: 'Escape' }); }); p.update();
    expect(p.store.state.value.picking).toBeNull();
    expect(p.store.state.value.open).toBe(true);
    await act(async () => { fireEvent.keyDown(window, { key: 'Escape' }); }); p.update();
    expect(p.store.state.value.open).toBe(false);
    p.store.open(); p.update();
    expect(p.r.getByTestId('fea-max-stress').textContent).toBe('100 MPa');
  });
  it('the colour scale starts at 0, as the colours do', async () => {
    const p = panel([fakeResult({ vonMises: [40, 100, 50, 60, 70, 80] })]);
    p.store.pickFor('support', ['left']); p.store.pickFor(1, ['top']); p.update();
    await p.run();
    expect(p.r.getByRole('img', { name: /stress/i }).textContent).toMatch(/^0/);
  });
  it('is built from the standard panel pieces', async () => {
    const p = panel([fakeResult()]);
    p.store.pickFor('support', ['left']); p.store.pickFor(1, ['top']); p.update();
    await p.run();
    expect([...p.r.container.querySelectorAll('.fedit-sec')].map((e) => e.getAttribute('data-section'))).toEqual(['fea.supports', 'fea.loads', 'fea.material', 'fea.results']);
    expect(p.r.container.querySelectorAll('h4, small')).toHaveLength(0);
    expect(p.r.container.querySelector('.fedit-footer [data-testid=fea-run]')).toBeTruthy();
    expect(p.r.container.querySelectorAll('[role=radiogroup]')).toHaveLength(4);
    expect(p.r.container.querySelector('[data-help="fea.results"]')).toBeTruthy();
  });
  it('clearing the element size goes back to automatic, and a cleared load value is refused', async () => {
    const p = panel();
    const type = async (label: string, v: string) => { const el = p.r.getByLabelText(label) as HTMLInputElement; await act(async () => { fireEvent.input(el, { target: { value: v } }); fireEvent.change(el, { target: { value: v } }); fireEvent.blur(el); }); p.update(); };
    await type('Element size', '5');
    expect(p.store.state.value.meshSize).toBe(5);
    await type('Element size', '');
    expect(p.store.state.value.meshSize).toBeNull();
    await type('Value', '');
    expect(Number.isNaN(p.store.state.value.loads[0]!.value)).toBe(true);
  });
  it('opens where the other tool panels do: the editor card, beside the left panel', () => {
    const p = panel([], { left: 280 });
    const card = p.r.getByTestId('fea-panel');
    expect(card.classList.contains('editor-card')).toBe(true);
    expect(card.style.left).toBe('280px');
  });
});

describe('what the panel draws on the part', () => {
  const surface = boxSurface();   // the same body the store analyses
  const view = { project: (at: readonly number[]) => ({ x: at[0]! * 10 + at[2]! * 3, y: -at[1]! * 10 - at[2]! * 10, facing: true }), onFrame: () => () => {} };
  const drawn = (o: Partial<FeaPanelProps> = {}, answers: Parameters<typeof fakeRunner> = []) => panel(answers, { surface, view, featureName: () => 'Extrude 1', ...o });
  const setUp = (p: ReturnType<typeof panel>) => { p.store.pickFor('support', ['left']); p.store.pickFor(1, ['top']); p.update(); };

  it('names faces by feature and side, with the id on hover', () => {
    const p = drawn(); setUp(p);
    const chip = p.r.getByText('Extrude 1, left');
    expect(chip.closest('.fea-face')!.getAttribute('title')).toBe('left');
    expect(p.r.getByRole('button', { name: 'Remove Extrude 1, left' })).toBeTruthy();
  });
  it('takes the marks down when the view is withdrawn (the part rolled back), without failing', () => {
    const p = drawn(); setUp(p);
    p.props.view = undefined; p.update();
    expect(p.r.container.querySelectorAll('[data-mark]')).toHaveLength(0);
    expect(p.r.getByTestId('fea-panel')).toBeTruthy();
  });
  it('marks the held face and draws the load with its value', () => {
    const p = drawn(); setUp(p);
    expect(p.r.container.querySelectorAll('[data-mark="support"]')).toHaveLength(1);
    expect(p.r.container.querySelector('[data-mark="load"]')!.textContent).toBe('100 N');
    expect(p.r.container.querySelector('[data-mark="peak"]')).toBeNull();
  });
  it('after a run, labels the peak and offers the deformed shape', async () => {
    const p = drawn({}, [fakeResult()]); setUp(p);
    await p.run();
    expect(p.r.container.querySelector('[data-mark="peak"]')!.textContent).toBe('Max 100 MPa');
    const flat = vi.mocked(p.props.show).mock.lastCall![0]!.positions;
    expect(Math.max(...flat.filter((_, i) => i % 3 === 2))).toBe(0);
    await p.click(p.r.getByLabelText('Deformed shape'));
    const bent = vi.mocked(p.props.show).mock.lastCall![0]!.positions;
    expect(Math.max(...bent.filter((_, i) => i % 3 === 2))).toBeGreaterThan(0);
    expect(p.r.getByText(/times larger/)).toBeTruthy();
  });
  it('closing the panel takes the marks with it', () => {
    const p = drawn(); setUp(p);
    p.store.close(); p.update();
    expect(p.r.container.querySelector('[data-mark]')).toBeNull();
  });
  it('says a very large exaggeration as a plain number', async () => {
    const p = drawn({}, [fakeResult({ maxDisplacement: { value: 1e-6, node: 1, position: [10, 0, 0], faces: ['top'] } })]); setUp(p);
    await p.run();
    await p.click(p.r.getByLabelText('Deformed shape'));
    expect(p.r.getByText(/times larger/).textContent).not.toMatch(/e\+/);
  });
});

describe('Stress panel: how the result is drawn', () => {
  const solved = async () => {
    const p = panel([fakeResult()]);
    p.store.pickFor('support', ['left']); p.store.pickFor(1, ['top']); p.update();
    await p.run();
    return p;
  };
  const last = (p: Awaited<ReturnType<typeof solved>>) => vi.mocked(p.props.show).mock.lastCall![0];
  it('switches the scale, and fixes its limits', async () => {
    const p = await solved();
    const first = last(p)!.colors.slice();
    await p.click(p.r.getByRole('radio', { name: 'Green to red' }));
    expect(last(p)!.colors).not.toEqual(first);
    await p.click(p.r.getByRole('radio', { name: 'Fixed' }));
    fireEvent.input(p.r.getByLabelText('Highest'), { target: { value: '7' } });
    fireEvent.change(p.r.getByLabelText('Highest'), { target: { value: '7' } });
    p.update();
    expect(p.r.getByRole('img', { name: 'Von Mises stress' }).textContent).toContain('7');
  });
  it('shows and hides the mesh, the colours and the supports and loads', async () => {
    const p = await solved();
    expect(last(p)!.edges).toBeUndefined();
    await p.click(p.r.getByLabelText('Mesh'));
    expect(last(p)!.edges!.length).toBeGreaterThan(0);
    await p.click(p.r.getByLabelText('Colours'));
    expect(new Set(last(p)!.colors.map((c) => c.toFixed(1))).size).toBeLessThanOrEqual(3);
    await p.click(p.r.getByLabelText('Mesh'));
    expect(last(p)).toBeNull();
    expect(p.store.state.value.look.marks).toBe(true);
  });
  const type = async (p: Awaited<ReturnType<typeof solved>>, label: string, v: string) => {
    const el = p.r.getByLabelText(label) as HTMLInputElement;
    await act(async () => { fireEvent.input(el, { target: { value: v } }); fireEvent.change(el, { target: { value: v } }); });
    p.update();
  };
  const legend = (p: Awaited<ReturnType<typeof solved>>, name = 'Von Mises stress') => p.r.getByRole('img', { name }).textContent;
  it('says on the legend that values beyond a fixed limit are held at the end colour', async () => {
    const p = await solved();
    await p.click(p.r.getByRole('radio', { name: 'Fixed' }));
    await type(p, 'Highest', '7');
    await type(p, 'Lowest', '3');
    expect(legend(p)).toContain('≥ 7');
    expect(legend(p)).toContain('≤ 3');
    expect(p.r.container.querySelectorAll('.fea-legend .fea-row')[0]!.children).toHaveLength(3);
  });
  it('keeps typed limits for each view, and Fixed is lit only where they were set', async () => {
    const p = await solved();
    await p.click(p.r.getByRole('radio', { name: 'Fixed' }));
    await type(p, 'Highest', '7');
    await p.click(p.r.getByRole('radio', { name: 'Displacement' }));
    expect(p.r.getByRole('radio', { name: 'Automatic' }).getAttribute('aria-checked')).toBe('true');
    await p.click(p.r.getByRole('radio', { name: 'Von Mises stress' }));
    expect((p.r.getByLabelText('Highest') as HTMLInputElement).value).toBe('7');
    p.store.sync('a', '1'); p.store.sync('b', '2'); p.update();
    expect(p.store.state.value.look.limits.stress).toEqual({ fixed: true, lo: null, hi: 7 });
  });
  it('says the lowest stress among the readings', async () => {
    const p = await solved();
    expect(p.r.getByTestId('fea-min-stress').textContent).toMatch(/MPa$/);
  });
  it('still draws the bent shape with colours and mesh off', async () => {
    const p = await solved();
    await p.click(p.r.getByLabelText('Deformed shape'));
    await p.click(p.r.getByLabelText('Colours'));
    expect(last(p)).not.toBeNull();
  });
  it('supports and loads switched off are back once the result is dropped', async () => {
    const p = panel([fakeResult()], { view: { project: () => ({ x: 0, y: 0, facing: true }), onFrame: () => () => {} }, surface: boxSurface() });
    p.store.pickFor('support', ['left']); p.store.pickFor(1, ['top']); p.update();
    await p.run();
    await p.click(p.r.getByLabelText('Supports and loads'));
    expect(p.r.container.querySelector('[data-mark="load"]')).toBeNull();
    p.store.setLoad(1, { value: 50 }); p.update();
    expect(p.r.container.querySelector('[data-mark="load"]')).toBeTruthy();
  });
  it('puts a value left of its mark when the view’s right rail would cover it', async () => {
    const box = vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 390, height: 700 } as DOMRect);
    const p = panel([fakeResult()], { view: { project: () => ({ x: 230, y: 100, facing: true }), onFrame: () => () => {} }, surface: boxSurface() });
    p.store.pickFor('support', ['left']); p.store.pickFor(1, ['top']); p.update();
    await p.run();
    expect(p.r.container.querySelector('[data-mark="peak"] text')!.getAttribute('text-anchor')).toBe('end');
    box.mockRestore();
  });
  it('offers to save the result as a picture', async () => {
    const save = vi.fn(async () => true);
    const p = panel([fakeResult()], { savePicture: save });
    p.store.pickFor('support', ['left']); p.store.pickFor(1, ['top']); p.update();
    await p.run();
    await p.click(p.r.getByRole('button', { name: 'Save picture' }));
    expect(save).toHaveBeenCalledTimes(1);
    const spec = (save.mock.calls[0] as unknown as [{ title: string; ticks: string[]; name: string }])[0];
    expect(spec.title).toBe('Von Mises stress (MPa)');
    expect(spec.ticks).toHaveLength(3);
    expect(spec.name).toBe('stress.png');
  });
  const saved = async (over: Parameters<typeof panel>[1], before: string[] = []) => {
    const p = panel([fakeResult()], over);
    p.store.pickFor('support', ['left']); p.store.pickFor(1, ['top']); p.update();
    await p.run();
    for (const label of before) await p.click(p.r.getByLabelText(label));
    await p.click(p.r.getByRole('button', { name: 'Save picture' }));
    return p;
  };
  it('the picture says how much the movement is magnified, and drops the colour bar with the colours off', async () => {
    const save = vi.fn(async () => true);
    await saved({ savePicture: save }, ['Deformed shape', 'Colours']);
    const spec = (save.mock.calls[0] as unknown as [{ lines: string[]; colours: string[]; ticks: string[] }])[0];
    expect(spec.lines.some((l) => l.startsWith('Movement drawn'))).toBe(true);
    expect(spec.colours).toEqual([]);
    expect(spec.ticks).toEqual([]);
  });
  it('a mark facing away is sent to the picture as behind', async () => {
    const save = vi.fn(async () => true);
    await saved({ savePicture: save, view: { project: () => ({ x: 5, y: 5, facing: false }), onFrame: () => () => {} }, surface: boxSurface() });
    const spec = (save.mock.calls[0] as unknown as [{ points: Array<{ behind?: boolean }> }])[0];
    expect(spec.points.length).toBe(2);
    expect(spec.points.every((q) => q.behind)).toBe(true);
  });
  it('says so when the picture could not be saved', async () => {
    const p = await saved({ savePicture: vi.fn(async () => false) });
    expect(p.r.container.textContent).toContain('The picture could not be saved.');
  });
});
