import { afterEach, describe, expect, it } from 'vitest';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/preact';
import type { EditOp } from '@ck/session';
import type { AsmReport } from './kernel';
import { AssemblyPanel, type AsmHost, type Section } from './AssemblyPanel';
import { NO_EXPLODE } from './model';
import '../i18n';

afterEach(() => cleanup());

const part = (name: string, material = 'steel') => ({ format: 'ck-part', version: 1, name, material, features: [{ type: 'sketch', id: 'F1' }] });
const DOC = {
  name: 'Asm',
  features: [
    { id: 'F1', type: 'insertPart', name: 'Block', part: part('Block', 'aluminium'), fixed: true },
    { id: 'F2', type: 'insertPart', name: 'Bolt', part: part('Bolt') },
    { id: 'F3', type: 'mate', kind: 'coincident', name: 'Seat', a: 'F2.C0@F2.1', b: 'F2.C1@F1.1' },
  ],
};
const FACES = ['F2.C1@F1.1', 'F2.S.e1@F1.1', 'F2.C0@F2.1', 'F4.S.e1@F2.1'];

function host(over: Partial<AsmHost> = {}) {
  const calls = { edits: [] as EditOp[][], selects: [] as string[][], saved: [] as Array<[string, string]>, notes: [] as string[], explode: [] as unknown[], hidden: [] as string[] };
  const h: AsmHost = {
    doc: DOC as never, dof: new Map([['F2', 1], ['F1', 0]]), errors: new Map(), hidden: [], explode: NO_EXPLODE, selection: [],
    faceNames: () => FACES, bodyFaces: (n) => [n], select: (n) => { calls.selects.push(n); }, frame: () => {},
    edit: async (ops) => { calls.edits.push(ops); return true; }, preview: async () => ({ ok: true }), cancelPreview: async () => {},
    samples: async () => [{ id: 's1', title: 'Sample one', url: '/s1.ckpart' }], readUrl: async () => JSON.stringify(part('Sample one')),
    openFile: async () => null, saveFile: async (n, d) => { calls.saved.push([n, d]); }, partVolume: async (p) => ((p as { name: string }).name === 'Bolt' ? 2000 : 30000),
    notify: (t) => { calls.notes.push(t); }, toggleHidden: (id) => { calls.hidden.push(id); }, setExplode: (p) => { calls.explode.push(p); },
    interference: { data: null, stale: false, busy: false, run: () => {} },
    ...over,
  };
  return { h, calls };
}
const mount = (h: AsmHost, section: Section = 'parts') => render(<AssemblyPanel host={h} section={section} onSection={() => {}} />);
const btn = (c: HTMLElement, label: string) => c.querySelector(`button[aria-label="${label}"]`) as HTMLButtonElement;
/** Open a remembered section (EditorSection) if it is closed. */
const openSec = (r: ReturnType<typeof mount>, id: string) => { const sec = r.container.querySelector(`.fedit-sec[data-section="${id}"]`)!; if (sec.classList.contains('closed')) fireEvent.click(sec.querySelector('.fedit-sec-head')!); };
/** The mate editor's confirm (the header tick): Apply for a new mate, Update for an edited one. */
const confirm = (r: ReturnType<typeof mount>) => r.container.querySelector('[data-panel="mate-editor"] .fedit-confirm') as HTMLButtonElement;
/** Select a component row and return its detail panel (placement and actions). */
const detail = (r: ReturnType<typeof mount>, i: number) => { fireEvent.click(r.container.querySelectorAll('.asm-row')[i]); return r.container.querySelector('.asm-detail') as HTMLElement; };

describe('mate picking', () => {
  const armed = (r: ReturnType<typeof mount>) => [...r.container.querySelectorAll('.asm-ref button.fedit-pick')].map((b) => b.getAttribute('aria-pressed') === 'true');
  it('a face selected beforehand fills the first slot and the second is armed', () => {
    const { h } = host({ selection: ['F2.C0@F2.1'] });
    const r = mount(h, 'mates');
    fireEvent.click(r.getByText('New mate'));
    expect(r.container.textContent).toContain('Bolt \u00B7 F2.C0');
    expect(armed(r)).toEqual([false, true]);
  });
  it('picking moves on by itself, previews when both are in, and says why a click was ignored', async () => {
    let previews = 0;
    const { h } = host({ preview: async () => { previews++; return { ok: true }; } });
    const r = mount(h, 'mates');
    fireEvent.click(r.getByText('New mate'));
    expect(armed(r)).toEqual([true, false]);
    const click = (name: string) => r.rerender(<AssemblyPanel host={{ ...h, selection: [name] }} section="mates" onSection={() => {}} />);
    click('F2.C1@F1.1|F2.S.e1@F1.1#1');
    await waitFor(() => expect(r.container.textContent).toContain('Pick a face.'));
    click('F2.C0@F2.1');
    await waitFor(() => expect(armed(r)).toEqual([false, true]));
    click('F2.C1@F1.1');
    await waitFor(() => expect(previews).toBe(1));
    expect(armed(r)).toEqual([false, false]);
  });
});

describe('the first part inserted', () => {
  const insertSample = async (over: Partial<AsmHost>) => {
    const { h, calls } = host(over);
    const r = mount(h);
    openSec(r, 'asm.insert');
    await waitFor(() => expect(r.container.querySelectorAll('option').length).toBeGreaterThan(1));
    fireEvent.change(r.getByLabelText('Sample part'), { target: { value: '/s1.ckpart' } });
    await waitFor(() => expect(r.container.querySelector('.asm-chosen')).toBeTruthy());
    fireEvent.click(r.getByText('Insert'));
    await waitFor(() => expect(calls.edits.length).toBe(1));
    return (calls.edits[0]![0] as unknown as { feature: { fixed?: boolean } }).feature;
  };
  it('is fixed, so the parts mated to it have something to move against', async () => {
    expect((await insertSample({ doc: { name: 'Asm', features: [] } as never })).fixed).toBe(true);
  });
  it('later parts are not', async () => {
    expect((await insertSample({})).fixed).toBeUndefined();
  });
});

describe('AssemblyPanel parts', () => {
  it('lists components with their DOF and fixed state', () => {
    const { h } = host();
    const r = mount(h);
    const rows = [...r.container.querySelectorAll('.asm-row')].map((x) => x.textContent);
    expect(rows[0]).toContain('Block'); expect(rows[0]).toContain('fixed');
    expect(rows[1]).toContain('1 DOF remaining');
  });
  it('inserts a chosen sample with its placement', async () => {
    const { h, calls } = host();
    const r = mount(h);
    openSec(r, 'asm.insert');
    await waitFor(() => expect(r.container.querySelectorAll('option').length).toBeGreaterThan(1));
    fireEvent.change(r.getByLabelText('Sample part'), { target: { value: '/s1.ckpart' } });
    await waitFor(() => expect(r.container.querySelector('.asm-chosen')?.textContent).toBe('Sample one'));
    fireEvent.input(r.getByLabelText('X'), { target: { value: '12' } });
    fireEvent.click(r.getByText('Insert'));
    await waitFor(() => expect(calls.edits.length).toBe(1));
    expect(calls.edits[0][0]).toMatchObject({ op: 'add', feature: { type: 'insertPart', name: 'Sample one', dx: 12, source: 's1' } });
  });
  it('Refresh from source updates a changed sample component in one edit, keeping placement and material', async () => {
    const doc = { name: 'Asm', features: [
      { id: 'F1', type: 'insertPart', name: 'Mine', source: 's1', dx: 5, part: { ...part('Sample one', 'brass'), features: [] } },
      { id: 'F2', type: 'insertPart', name: 'Same', source: 's1', part: part('Sample one') },
      { id: 'F3', type: 'insertPart', name: 'Gone', source: 'nope', part: part('X') },
    ] };
    const noMat = () => { const p = part('Sample one') as Record<string, unknown>; delete p.material; return p; };
    const { h, calls } = host({ doc: doc as never, readUrl: async (u) => JSON.stringify(u === '/s1.ckpart' ? { ...noMat(), features: [{ type: 'sketch', id: 'F1' }] } : part('Sample one')) });
    const r = mount(h);
    await waitFor(() => expect(h.samples).toBeTruthy());
    await new Promise((res) => setTimeout(res, 0));
    fireEvent.click(r.container.querySelector('[data-action="refresh-all"]') as HTMLElement);
    await waitFor(() => expect(calls.edits.length).toBe(1));
    // F1 changed (its features differ) and keeps its brass; F2 is already current (steel kept); F3's source is not in the list
    expect(calls.edits[0]).toEqual([{ op: 'set', id: 'F1', path: 'part', value: expect.objectContaining({ material: 'brass', features: [{ type: 'sketch', id: 'F1' }] }) }]);
    expect(calls.notes.at(-1)).toBe('1 updated, 1 already current, 1 source not available');
  });
  it('Update all brings every out-of-date linked component up to date in one edit', async () => {
    const linked = (id: string, name: string) => ({ id, type: 'insertPart', name, part: part(name), linkedRef: { sourceKind: 'tab', sourceUri: `tab:${name}`, sourceHash: 'old', outOfDate: false } });
    const doc = { name: 'Asm', features: [linked('F1', 'Block'), linked('F2', 'Bolt'), { id: 'F3', type: 'insertPart', name: 'Plain', part: part('Plain') }] };
    const fresh = (name: string) => ({ sourceUri: `tab:${name}`, sourceKind: 'tab' as const, name, part: { ...part(name), features: [] } });
    const { h, calls } = host({ doc: doc as never, linkedSources: [fresh('Block'), fresh('Bolt')] });
    const r = mount(h);
    fireEvent.click(r.container.querySelector('[data-action="update-all-links"]') as HTMLElement);
    await waitFor(() => expect(calls.edits.length).toBe(1));
    expect(calls.edits[0].filter((o) => (o as { path?: string }).path === 'part').map((o) => (o as { id: string }).id)).toEqual(['F1', 'F2']);
    cleanup();
    expect(mount(host().h).container.querySelector('[data-action="update-all-links"]')).toBeNull();   // nothing linked, no button
  });
  it('a selected component has an Edit part button that asks the app to open that component\'s own part', () => {
    const opened: string[] = [];
    const r = mount(host({ editPart: (id) => { opened.push(id); } }).h);
    expect(r.container.querySelector('button[data-action="edit-part"]')).toBeNull();   // the actions show for the selected row only
    fireEvent.click(detail(r, 1).querySelector('button[data-action="edit-part"]')!);
    expect(opened).toEqual(['F2']);
    cleanup();
    const plain = mount(host().h);
    expect(detail(plain, 1).querySelector('button[data-action="edit-part"]')).toBeNull();   // an app that cannot edit parts shows no button
  });
  it('a component row keeps its name readable: the row holds only the name, the DOF and the eye; the rest is in the selected row', () => {
    const r = mount(host({ editPart: () => {} }).h);
    const row = r.container.querySelectorAll('.asm-row')[1] as HTMLElement;
    expect([...row.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'))).toEqual(['Hide']);
    expect(row.querySelector('.asm-name')?.textContent).toBe('Bolt');
  });
  it('shows, suppresses, floats and deletes a component (with its mate) through ops', async () => {
    const { h, calls } = host();
    const r = mount(h);
    const bolt = r.container.querySelectorAll('.asm-row')[1] as HTMLElement;
    fireEvent.click(btn(bolt, 'Hide')); expect(calls.hidden).toEqual(['F2']);
    const d = detail(r, 1);
    fireEvent.click(btn(d, 'Suppress')); expect(calls.edits[0]).toEqual([{ op: 'set', id: 'F2', path: 'suppressed', value: true }]);
    fireEvent.click(btn(d, 'Fix')); expect(calls.edits[1]).toEqual([{ op: 'set', id: 'F2', path: 'fixed', value: true }]);
    fireEvent.click(btn(d, 'Delete component'));
    await waitFor(() => expect(calls.edits.length).toBe(3));
    expect(calls.edits[2].map((o) => (o as { id: string }).id)).toEqual(['F3', 'F2']);
  });
  it('rename commits a set of name; a click selects the faces of the component', async () => {
    const { h, calls } = host();
    const r = mount(h);
    const d = detail(r, 1);
    expect(calls.selects.at(-1)).toEqual(['F2.C0@F2.1', 'F4.S.e1@F2.1']);
    fireEvent.click(btn(d, 'Rename'));
    const input = r.container.querySelector('input.inline-name') as HTMLInputElement;
    fireEvent.input(input, { target: { value: 'Screw' } }); input.value = 'Screw';
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(calls.edits.at(-1)).toEqual([{ op: 'set', id: 'F2', path: 'name', value: 'Screw' }]);
  });
});

describe('AssemblyPanel mates', () => {
  it('lists mates with their components and edits or deletes them', () => {
    const { h, calls } = host();
    const r = mount(h, 'mates');
    expect(r.container.querySelector('.asm-tip')?.textContent).toContain('Bolt: 1 DOF remaining');
    const row = r.container.querySelector('.asm-row') as HTMLElement;
    expect(row.textContent).toContain('Seat'); expect(row.textContent).toContain('Bolt to Block');
    fireEvent.click(btn(row, 'Delete'));
    expect(calls.edits[0]).toEqual([{ op: 'remove', id: 'F3' }]);
  });
  it('a new mate: kind, pick two faces from the selection, flip, apply adds the feature; pending kinds are disabled', async () => {
    const { h, calls } = host();
    const r = mount(h, 'mates');
    fireEvent.click(r.getByText('New mate'));
    expect(r.container.querySelector('option[value="cam"]')).toBeNull();   // not built: not offered
    expect(confirm(r).getAttribute('aria-disabled')).toBe('true');
    // a new mate is already picking its first face
    r.rerender(<AssemblyPanel host={{ ...h, selection: ['F2.C0@F2.1'] }} section="mates" onSection={() => {}} />);
    await waitFor(() => expect(r.container.textContent).toContain('Bolt \u00B7 F2.C0'));
    r.rerender(<AssemblyPanel host={{ ...h, selection: [] }} section="mates" onSection={() => {}} />);   // arming a pick clears the selection
    r.rerender(<AssemblyPanel host={{ ...h, selection: ['F2.C1@F1.1'] }} section="mates" onSection={() => {}} />);
    await waitFor(() => expect(r.container.textContent).toContain('Block \u00B7 F2.C1'));
    fireEvent.click(r.getByLabelText('Flip'));
    fireEvent.click(confirm(r));
    await waitFor(() => expect(calls.edits.length).toBe(1));
    expect(calls.edits[0][0]).toEqual({ op: 'add', feature: { type: 'mate', kind: 'coincident', a: 'F2.C0@F2.1', b: 'F2.C1@F1.1', flip: true } });
  });
  it('editing a mate sets only the changed fields; a failed mate shows the kernel code', async () => {
    const { h, calls } = host({ errors: new Map([['F3', 'mateGeometry']]) });
    const r = mount(h, 'mates');
    expect(r.container.textContent).toContain('mateGeometry');
    fireEvent.click(btn(r.container.querySelector('.asm-row') as HTMLElement, 'Edit'));
    fireEvent.click(r.getByLabelText('Flip'));
    fireEvent.click(confirm(r));
    await waitFor(() => expect(calls.edits.length).toBe(1));
    expect(calls.edits[0]).toEqual([{ op: 'set', id: 'F3', path: 'flip', value: true }]);
  });
});

const REPORT: AsmReport = {
  dof: { total: 2, translational: 1, rotational: 1 },
  components: [{ id: 'F1', fixed: true, dof: 0, translational: 0, rotational: 0 }, { id: 'F2', fixed: false, dof: 2, translational: 1, rotational: 1 }],
  overConstrained: true, redundant: ['F4'], conflicts: [{ mate: 'F5', with: ['F3', 'F4'] }],
};
const DOC2 = { ...DOC, features: [...DOC.features,
  { id: 'F4', type: 'mate', kind: 'parallel', a: 'F2.C0@F2.1', b: 'F2.C1@F1.1' },
  { id: 'F5', type: 'mate', kind: 'hinge', a: 'F2.C0@F2.1', b: 'F2.C1@F1.1' },
  { id: 'F6', type: 'mate', kind: 'width', a: 'F2.C0@F2.1', b: 'F2.C1@F1.1' }] };

describe('AssemblyPanel degrees-of-freedom report', () => {
  it('shows the total with its split, each component, and the over-constrained banner naming redundant and conflicting mates', () => {
    const { h } = host({ doc: DOC2 as never, report: REPORT });
    const r = mount(h, 'mates');
    expect(r.container.querySelector('.asm-rep-total')?.textContent).toContain('2 DOF remaining');
    expect(r.container.querySelector('.asm-rep-total')?.textContent).toContain('1 translational, 1 rotational');
    const comps = [...r.container.querySelectorAll('.asm-rep-comps li')].map((x) => x.textContent);
    expect(comps[0]).toContain('Block'); expect(comps[0]).toContain('fixed');
    expect(comps[1]).toContain('Bolt'); expect(comps[1]).toContain('2 DOF (1 T, 1 R)');
    const banner = r.container.querySelector('.asm-banner')!;
    expect(banner.textContent).toContain('Over-constrained');
    expect(banner.textContent).toContain('Parallel F4');
    expect(banner.textContent).toContain('Hinge F5 conflicts with Seat, Parallel F4');
  });
  it('a click on a conflict row selects that mate and its faces', () => {
    const { h, calls } = host({ doc: DOC2 as never, report: REPORT });
    const r = mount(h, 'mates');
    fireEvent.click(r.container.querySelector('.asm-pair.conflict') as HTMLElement);
    expect(calls.selects.at(-1)).toEqual(['F2.C0@F2.1', 'F2.C1@F1.1']);
    expect([...r.container.querySelectorAll('.asm-row.sel .row-id')].map((x) => x.textContent)).toEqual(['F5']);
  });
  it('names the rolled-back mates with the kernel detail', () => {
    const { h } = host({ doc: DOC2 as never, report: null, featureErrors: new Map([['F5', { code: 'mateConflict', mates: ['F5', 'F3'] }], ['F6', { code: 'mateGeometry', detail: 'width needs parallel planes' }]]) });
    const r = mount(h, 'mates');
    const notes = [...r.container.querySelectorAll('.asm-report .asm-note')].map((x) => x.textContent);
    expect(notes[0]).toContain('Hinge F5 was rolled back'); expect(notes[0]).toContain('together with Seat');
    expect(notes[1]).toContain('width needs parallel planes');
    expect(r.container.textContent).toContain('rolled back');
  });
});

describe('AssemblyPanel mate kinds', () => {
  const pick = async (r: ReturnType<typeof mount>, h: AsmHost, i: number, face: string) => {
    const b = r.container.querySelectorAll('.asm-ref button.fedit-pick')[i] as HTMLButtonElement;
    if (b.getAttribute('aria-pressed') !== 'true') fireEvent.click(b);
    r.rerender(<AssemblyPanel host={{ ...h, selection: [face] }} section="mates" onSection={() => {}} />);
    await waitFor(() => expect(r.container.querySelector(`.asm-ref-v[title="${face}"]`)).toBeTruthy());
    r.rerender(<AssemblyPanel host={{ ...h, selection: [] }} section="mates" onSection={() => {}} />);
  };
  it('offers every kind the kernel solves, and none it does not yet', () => {
    const { h } = host();
    const r = mount(h, 'mates');
    fireEvent.click(r.getByText('New mate'));
    for (const k of ['angle', 'perpendicular', 'tangent', 'lock', 'symmetric', 'width', 'limits', 'hinge', 'slot', 'screw', 'gear', 'rackPinion']) expect((r.container.querySelector(`option[value="${k}"]`) as HTMLOptionElement).disabled).toBe(false);
    for (const k of ['profileCenter', 'path', 'linearCoupler', 'cam', 'universalJoint']) expect(r.container.querySelector(`option[value="${k}"]`)).toBeNull();
    // face mates first; connector joints last, and greyed with the reason while no part has a mate connector
    expect([...r.container.querySelectorAll('optgroup')].map((g) => g.getAttribute('label'))).toEqual(['Standard', 'Advanced', 'Mechanical', 'Connector joints']);
    const rev = r.container.querySelector('option[value="revolute"]') as HTMLOptionElement;
    expect(rev.disabled).toBe(true);
    expect(rev.title).toContain('mate connector');
    // a concentric mate has no Flip (the kernel ignores it)
    fireEvent.change(r.getByLabelText('Kind'), { target: { value: 'concentric' } });
    expect(r.queryByLabelText('Flip')).toBeNull();
  });
  it('a gear mate: ratio and Drive fields, the test slider previews the motion, Apply writes ratio and angle', async () => {
    const previews: EditOp[][] = [];
    const { h, calls } = host({ preview: async (ops) => { previews.push(ops); return { ok: true }; } });
    const r = mount(h, 'mates');
    fireEvent.click(r.getByText('New mate'));
    fireEvent.change(r.getByLabelText('Kind'), { target: { value: 'gear' } });
    await pick(r, h, 0, 'F2.C0@F2.1'); await pick(r, h, 1, 'F2.C1@F1.1');
    fireEvent.input(r.getByLabelText('Ratio'), { target: { value: '2' } });
    fireEvent.input(r.getByLabelText('Test drive'), { target: { value: '40' } });
    await waitFor(() => expect(previews.at(-1)?.[0]).toMatchObject({ op: 'add', feature: { kind: 'gear', ratio: 2, angle: 40, flip: false } }));
    expect((r.getByLabelText('Drive') as HTMLInputElement).value).toBe('40');
    fireEvent.click(confirm(r));
    await waitFor(() => expect(calls.edits.length).toBe(1));
    expect(calls.edits[0][0]).toMatchObject({ op: 'add', feature: { type: 'mate', kind: 'gear', a: 'F2.C0@F2.1', b: 'F2.C1@F1.1', ratio: 2, angle: 40 } });
  });
  it('a hinge needs two refs; clearing its optional stop replaces the feature', async () => {
    const doc = { ...DOC, features: [...DOC.features, { id: 'F4', type: 'mate', kind: 'hinge', a: 'F2.C0@F2.1', b: 'F2.C1@F1.1', a2: 'F2.S.e1@F1.1' }] };
    const { h, calls } = host({ doc: doc as never });
    const r = mount(h, 'mates');
    fireEvent.click(btn(r.container.querySelectorAll('.asm-row')[1] as HTMLElement, 'Edit'));
    fireEvent.click(r.container.querySelector('button[aria-label^="Clear"]') as HTMLElement);
    fireEvent.click(confirm(r));
    await waitFor(() => expect(calls.edits.length).toBe(1));
    expect(calls.edits[0][0]).toEqual({ op: 'replace', id: 'F4', feature: { type: 'mate', kind: 'hinge', id: 'F4', a: 'F2.C0@F2.1', b: 'F2.C1@F1.1' } });
  });
  it('connector mates: lists connectors in dropdowns and applies fastened/revolute mates with modifiers and limits', async () => {
    const connPart = (name: string, cid: string, cname: string) => ({ format: 'ck-part', version: 1, name, features: [{ type: 'connector', id: cid, name: cname }] });
    const doc = {
      name: 'Asm',
      features: [
        { id: 'I1', type: 'insertPart', name: 'Base', part: connPart('Base', 'C_TOP', 'Top'), fixed: true },
        { id: 'I2', type: 'insertPart', name: 'Arm', part: connPart('Arm', 'C_BOT', 'Bottom') },
      ],
    };
    const { h, calls } = host({ doc: doc as never });
    const r = mount(h, 'mates');
    fireEvent.click(r.getByText('New mate'));
    fireEvent.change(r.getByLabelText('Kind'), { target: { value: 'revolute' } });
    fireEvent.change(r.getByLabelText('First'), { target: { value: 'I1:C_TOP' } });
    fireEvent.change(r.getByLabelText('Second'), { target: { value: 'I2:C_BOT' } });
    fireEvent.input(r.getByLabelText('Offset Z'), { target: { value: '5' } });
    fireEvent.input(r.getByLabelText('Rotate Z'), { target: { value: '90' } });
    fireEvent.input(r.getByLabelText('Minimum'), { target: { value: '-20' } });
    fireEvent.input(r.getByLabelText('Maximum'), { target: { value: '20' } });
    fireEvent.click(r.getByText('Flip'));
    fireEvent.click(confirm(r));
    await waitFor(() => expect(calls.edits.length).toBe(1));
    expect(calls.edits[0][0]).toEqual({
      op: 'add',
      feature: {
        type: 'mate', kind: 'revolute',
        a: { kind: 'connector', id: 'C_TOP', component: 'I1' },
        b: { kind: 'connector', id: 'C_BOT', component: 'I2' },
        flip: true, offset: [0, 0, 5], rotateZ: 90, min: -20, max: 20,
      },
    });
  });
});

describe('AssemblyPanel interference, BOM and explode', () => {
  it('lists interfering pairs by component with the shared volume and selects both bodies', () => {
    const { h, calls } = host({ interference: { data: { bodies: 2, pairs: [{ a: 'F2.C0@F2.1', b: 'F2.C1@F1.1', volume: 12.5 }, { a: 'F2.C0@F2.1', b: 'F2.S.e1@F1.1', error: 'booleanFailed' }] }, stale: false, busy: false, run: () => {} } });
    const r = mount(h, 'interference');
    const pairs = r.container.querySelectorAll('.asm-pair');
    expect(pairs[0].textContent).toContain('Bolt ∩ Block'); expect(pairs[0].textContent).toContain('12.5 mm');
    expect(pairs[1].textContent).toContain('booleanFailed');
    fireEvent.click(pairs[0]);
    expect(calls.selects.at(-1)).toEqual(['F2.C0@F2.1', 'F2.C1@F1.1']);
  });
  it('BOM: warns while a component is shown only as far as its part builds', async () => {
    const { h } = host({ components: [{ id: 'F2', dof: 1, partial: true }] });
    const r = mount(h, 'bom');
    await waitFor(() => expect(r.container.querySelectorAll('.asm-bom-row').length).toBe(2));
    expect(r.container.querySelector('.asm-note.warn')?.textContent).toMatch(/^Not every part builds \(.+\): the masses and the total leave out what does not build\.$/);
    const plain = mount(host().h, 'bom');
    await waitFor(() => expect(plain.container.querySelectorAll('.asm-bom-row').length).toBe(2));
    expect(plain.container.querySelector('.asm-note.warn')).toBeNull();
  });
  it('BOM: quantity by part, mass from volume and density, total, row click selects, CSV through saveFile', async () => {
    const { h, calls } = host();
    const r = mount(h, 'bom');
    await waitFor(() => expect(r.container.querySelectorAll('.asm-bom-row').length).toBe(2));
    await waitFor(() => expect(r.container.querySelector('tfoot')?.textContent).toContain('g'));
    const rows = [...r.container.querySelectorAll('.asm-bom-row')].map((x) => x.textContent);
    expect(rows[0]).toContain('Block'); expect(rows[0]).toContain('81 g');
    expect(rows[1]).toContain('15.7 g');
    fireEvent.click(r.container.querySelectorAll('.asm-bom-row')[1]);
    expect(calls.selects.at(-1)).toEqual(['F2.C0@F2.1', 'F4.S.e1@F2.1']);
    fireEvent.click(r.getByText('Save CSV'));
    await waitFor(() => expect(calls.saved.length).toBe(1));
    expect(calls.saved[0][0]).toBe('bom.csv');
    expect(calls.saved[0][1].split('\r\n')[2]).toBe('2,Bolt,1,steel,15.7,15.7');
  });
  it('explode: spread, direction, reset and an axis drag patch the state', () => {
    const { h, calls } = host();
    const r = mount(h, 'explode');
    fireEvent.input(r.getByLabelText('Spread'), { target: { value: '1.5' } });
    fireEvent.change(r.getByLabelText('Direction'), { target: { value: 'z' } });
    fireEvent.input(r.getByLabelText('Drag the offset'), { target: { value: '40' } });
    fireEvent.click(r.getByText('Reset'));
    expect(calls.explode).toEqual([{ spread: 1.5 }, { dir: 'z' }, { manual: { F1: [0, 0, 40] } }, { spread: 0, dir: 'auto', manual: {} }]);
  });
});
