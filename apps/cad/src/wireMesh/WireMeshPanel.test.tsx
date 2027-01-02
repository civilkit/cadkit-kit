import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/preact';
import { unzipSync } from 'fflate';
import { WireMeshPanel, type MeshHost, type MeshLine } from './WireMeshPanel';
import { sphere } from './testShapes';
import '../i18n';

afterEach(() => { cleanup(); localStorage.clear(); });

function mount(saved: Record<string, unknown> | null = null, bodies = [{ name: 'Ball', positions: sphere() }]) {
  const log = { lines: [] as Array<MeshLine[] | null>, files: [] as Array<{ name: string; data: string | Uint8Array }>, saved: [] as Array<Record<string, unknown>>, pick: null as null | ((p: [number, number, number] | null) => void) };
  const host: MeshHost = {
    bodies: () => bodies, key: () => bodies[0]?.positions, load: () => saved, store: (s) => log.saved.push(s as unknown as Record<string, unknown>),
    view: () => ({ toViewer: [0, -1, 0], up: [0, 0, 1] }), overlay: (l) => log.lines.push(l), pick: (f) => { log.pick = f; },
    save: (name, data) => log.files.push({ name, data }), close: () => undefined,
    edges: () => [], addMesh: (name, mesh) => { log.files.push({ name, data: mesh as never }); },
    openSvg: async () => ({ name: 'weave.svg', text: '<svg xmlns="http://www.w3.org/2000/svg" width="40mm" height="20mm" viewBox="0 0 40 20"><rect x="0" y="0" width="40" height="20"/></svg>' }),
  };
  const r = render(<WireMeshPanel host={host} />);
  // a field's input or select, a button, a result, a note or warning, or a mode, by its name
  const el = (id: string) => r.container.querySelector([`[data-path="${id}"] input`, `[data-path="${id}"] select`, `[data-act="${id}"]`, `[data-fact="${id}"]`, `[data-warn="${id}"]`, `[data-note="${id}"]`, `[data-wm="${id}"]`, `[data-path="mode"] [data-value="${id.replace('mode-', '')}"]`].join(', ')) as HTMLInputElement | null;
  /** open a section that starts closed */
  const open = (section: string) => { const sec = r.container.querySelector(`[data-section="${section}"]`)!; if (sec.classList.contains('closed')) fireEvent.click(sec.querySelector('.fedit-sec-head')!); };
  const set = (id: string, v: string) => fireEvent.change(el(id)!, { target: { value: v } });
  const lines = () => log.lines[log.lines.length - 1];
  return { ...r, log, el, set, open, lines, text: (id: string) => el(id)?.textContent ?? '' };
}

describe('Wire mesh panel', () => {
  it('drapes the body and shows the wires, their length and the skew warning', () => {
    const m = mount();
    expect(m.lines()!.length).toBeGreaterThan(100);
    expect(m.text('wires')).toMatch(/\d+/);
    expect(m.text('length')).toMatch(/ m$/);
    expect(m.text('weight')).toMatch(/ (g|kg)$/);
    expect(m.text('skewWarn')).toContain('40');
    // the limits are told behind the Results "?", not as a paragraph in the panel
    expect(m.container.textContent).not.toContain('not predicted');
    fireEvent.click(m.container.querySelector('[data-help="wm.results"]')!);
    expect(m.container.querySelector('[data-help-text="wm.results"]')!.textContent).toContain('not predicted');
  });
  it('draws each wire along the surface, not straight through it', () => {
    const m = mount({ cell: 20, wire: 1 });
    for (const l of m.lines()!) for (const q of l.points) expect(Math.hypot(q[0]!, q[1]!, q[2]!)).toBeGreaterThan(49.95);
    expect(m.lines()![0]!.points.length).toBeGreaterThan(3);
  });
  it('a change of cell or wire redrapes and is kept in the document', () => {
    const m = mount();
    const before = m.lines()!.length;
    m.set('cell', '12');
    expect(m.lines()!.length).toBeLessThan(before / 2);
    expect(m.log.saved.at(-1)).toMatchObject({ cell: 12, body: 'Ball' });
  });
  it('opens with what the document kept', () => {
    const m = mount({ body: 'Ball', cell: 9, wire: 1.2, side: '+z', angle: 30, material: 'aluminium' });
    expect(m.el('cell')!.value).toBe('9');
    expect(m.el('side')!.value).toBe('+z');
    expect(m.el('angle')!.value).toBe('30');
  });
  it('the start point can be picked on the part', () => {
    const m = mount();
    fireEvent.click(m.el('pick')!);
    m.log.pick!([30, -40, 0]);
    expect(m.log.saved.at(-1)).toMatchObject({ start: [30, -40, 0] });
    fireEvent.click(m.el('middle')!);
    expect(m.log.saved.at(-1)).toMatchObject({ start: null });
  });
  it('exports the blank and the former', async () => {
    const m = mount();
    fireEvent.click(m.el('svg')!);
    fireEvent.click(m.el('dxf')!);
    m.open('wm.former');
    fireEvent.click(m.el('former')!);
    await waitFor(() => expect(m.log.files.length).toBe(3), { timeout: 20000 });
    expect(m.log.files.map((f) => f.name)).toEqual(['Ball-mesh-blank.svg', 'Ball-mesh-blank.dxf', 'Ball-former.zip']);
    expect(Object.keys(unzipSync(m.log.files[2]!.data as Uint8Array)).length).toBeGreaterThanOrEqual(4);
    expect(m.text('pieces')).toMatch(/\d/);
  });
  it('says why a cell does not fit, and clears the drawing', () => {
    const m = mount();
    m.set('cell', '500');
    expect(m.text('error')).toContain('cell');
    expect(m.lines()).toBeNull();
    expect((m.el('svg') as unknown as HTMLButtonElement).disabled).toBe(true);
    expect(m.el('svg')!.title.length).toBeGreaterThan(0);   // greyed, with the reason
  });
  it('a wire as thick as the cell is refused', () => {
    const m = mount();
    m.set('wire', '50');
    expect(m.text('error').length).toBeGreaterThan(0);
  });
  it('with nothing to drape it says so', () => {
    expect(mount(null, []).text('error').length).toBeGreaterThan(0);
  });
  it('closing takes the wires off the model', () => {
    const m = mount();
    m.unmount();
    expect(m.lines()).toBeNull();
  });
});

describe('a pattern on the mesh', () => {
  it('is drawn on the part, kept in the document and put on the blank', async () => {
    const m = mount({ cell: 6, wire: 1 });
    const wires = m.lines()!.length;
    m.open('wm.drawing');
    fireEvent.click(m.el('load')!);
    await waitFor(() => expect(m.lines()!.length).toBeGreaterThan(wires));
    expect(m.lines()!.at(-1)!.color).toBeTruthy();
    expect(m.log.saved.at(-1)).toMatchObject({ pattern: { name: 'weave.svg', scale: 1 } });
    fireEvent.click(m.el('svg')!);
    expect(m.log.files[0]!.data).toContain('id="pattern"');
    m.set('scale', '500');
    expect(m.text('outside')).toMatch(/\d+%/);
    fireEvent.click(m.el('unload')!);
    expect(m.lines()!.length).toBe(wires);
  });
});

describe('the wire frame mode', () => {
  it('works out the wires, shows them and adds them as a body', async () => {
    const m = mount({ cell: 6, wire: 1 });
    fireEvent.click(m.el('mode-frame')!);
    // the wires are worked out after a tick and take seconds on a loaded machine
    await waitFor(() => expect(m.lines()?.length).toBe(Number(m.text('wires'))), { timeout: 20000 });
    expect(Number(m.text('wires'))).toBeGreaterThan(2);
    fireEvent.click(m.el('addBodies')!);
    expect(m.log.files.at(-1)!.name).toBe('Wire frame, Sections, two ways');
    m.open('wm.templates');
    fireEvent.click(m.el('tpl-pdf')!);
    expect(m.log.files.at(-1)!.name).toMatch(/bending-templates\.pdf$/);
    fireEvent.click(m.el('cutlist')!);
    expect(m.log.files.at(-1)!.data).toContain('wire,type,length_mm');
    fireEvent.click(m.el('mode-drape')!);
    expect(m.el('svg')).toBeTruthy();
  }, 60000);
  it('the square grid layout offers the placement, and its angle changes the wires', async () => {
    const m = mount({ cell: 6, wire: 1, mode: 'frame', framePattern: 'sections' });
    expect(m.el('angle')).toBeNull();
    await waitFor(() => expect(m.lines()?.length).toBe(Number(m.text('wires'))), { timeout: 20000 });
    const sections = m.lines()!.length;
    m.set('framePattern', 'grid');
    await waitFor(() => { expect(m.lines()?.length).toBe(Number(m.text('wires'))); expect(m.lines()!.length).not.toBe(sections); }, { timeout: 20000 });
    const before = JSON.stringify(m.lines()!.slice(0, 3).map((l) => l.points[1]));
    m.set('angle', '30');
    // the overlay is cleared while the wires are worked out again: wait for the new ones
    await waitFor(() => { expect(m.lines()?.length).toBe(Number(m.text('wires'))); expect(JSON.stringify(m.lines()!.slice(0, 3).map((l) => l.points[1]))).not.toBe(before); }, { timeout: 20000 });
  }, 60000);
});

describe('the flat panels mode', () => {
  it('flattens the skin, lists how much each panel stretches, and saves outlines', async () => {
    const m = mount({ cell: 6, wire: 1 });
    fireEvent.click(m.el('mode-panels')!);
    await waitFor(() => expect(m.el('preview')).toBeTruthy(), { timeout: 60_000 });
    expect(m.el('panelList')!.querySelectorAll('dt').length).toBeGreaterThan(1);
    await waitFor(() => expect(m.lines()?.length).toBeGreaterThan(1), { timeout: 20_000 });
    m.set('allowance', '8');
    fireEvent.click(m.el('flat-svg')!);
    expect(m.log.saved.at(-1)).toMatchObject({ allowance: 8 });
    expect(m.log.files.at(-1)!.name).toMatch(/flat-panels\.svg$/);
    expect(m.log.files.at(-1)!.data).toContain('Panel 1');
  }, 90_000);
});
