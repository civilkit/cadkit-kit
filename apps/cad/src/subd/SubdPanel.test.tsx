import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/preact';
import '../i18n';
import { SubdPanel, type SubdPanelProps } from './SubdPanel';

afterEach(cleanup);
const props = (over: Partial<SubdPanelProps> = {}): SubdPanelProps => ({
  mode: 'point', onMode: vi.fn(), selected: 0, onClear: vi.fn(), step: '5', onStep: vi.fn(), onMove: vi.fn(), dist: '10', onDist: vi.fn(), onExtrude: vi.fn(), canExtrude: false,
  onLoop: vi.fn(), canLoop: false, onCrease: vi.fn(), canCrease: false, level: 2, onLevel: vi.fn(), problems: [], onDone: vi.fn(), ...over,
});
const q = (c: Element, s: string) => c.querySelector(s) as HTMLButtonElement;

describe('Edit SubD panel', () => {
  it('says nothing is selected and keeps the edits off until something is picked', () => {
    const { container } = render(<SubdPanel {...props()} />);
    expect(container.textContent).toContain('Click or drag a point');
    expect(q(container, '[data-move="+X"]').disabled).toBe(true);
    expect(container.querySelector('[data-act="extrude"]')).toBeNull();   // only what applies to the mode is shown
    expect(container.querySelector('[data-act="loop"]')).toBeNull();
    const faces = render(<SubdPanel {...props({ mode: 'face' })} />).container;
    expect(q(faces, '[data-act="extrude"]').disabled).toBe(true);
    const edges = render(<SubdPanel {...props({ mode: 'edge' })} />).container;
    expect(q(edges, '[data-act="loop"]').disabled).toBe(true);
    expect(q(edges, '[data-act="crease"]').disabled).toBe(true);
  });
  it('a selection turns the move on and each button calls its edit', () => {
    const p = props({ selected: 2, canExtrude: true, canLoop: true, canCrease: true });
    const { container } = render(<SubdPanel {...p} />);
    expect(container.textContent).toContain('2 selected');
    fireEvent.click(q(container, '[data-move="-Z"]'));
    expect(p.onMove).toHaveBeenCalledWith(2, -1);
    fireEvent.click(q(container, '[data-mode="face"]'));
    expect(p.onMode).toHaveBeenCalledWith('face');
    const faces = render(<SubdPanel {...props({ mode: 'face', selected: 1, canExtrude: true, onExtrude: p.onExtrude })} />).container;
    fireEvent.click(q(faces, '[data-act="extrude"]'));
    const edges = render(<SubdPanel {...props({ mode: 'edge', selected: 1, canLoop: true, canCrease: true, onLoop: p.onLoop, onCrease: p.onCrease })} />).container;
    fireEvent.click(q(edges, '[data-act="loop"]'));
    fireEvent.click(q(edges, '[data-act="crease"]')); fireEvent.click(q(edges, '[data-act="uncrease"]'));
    expect(p.onExtrude).toHaveBeenCalled(); expect(p.onLoop).toHaveBeenCalled();
    expect((p.onCrease as ReturnType<typeof vi.fn>).mock.calls).toEqual([[true], [false]]);
  });
  it('shows why the cage cannot be smoothed', () => {
    const { container } = render(<SubdPanel {...props({ problems: ['an edge is shared by three faces'] })} />);
    expect(q(container, '[data-testid="subd-problem"]').textContent).toContain('an edge is shared by three faces');
  });
});

describe('Edit SubD body-panel tools', () => {
  const panel = (over: Record<string, unknown> = {}) => ({ mirror: false, plane: 'xz' as const, onMirror: vi.fn(), onPlane: vi.fn(), mirrorProblem: null, thickness: '0', onThickness: vi.fn(), side: 'back' as const, onSide: vi.fn(), canRebuild: true, edited: false, armed: false, onRebuild: vi.fn(), rebuildProblem: null, report: null, ...over });
  it('a plain SubD solid has no Panel section', () => {
    const { container } = render(<SubdPanel {...props()} />);
    expect(container.querySelector('[data-act="mirror"]')).toBeNull();
    expect(container.querySelector('[data-act="rebuild"]')).toBeNull();
  });
  it('the mirror box, the plane and the rebuild button call their handlers; the rebuild warning is always there', () => {
    const pn = panel();
    const { container } = render(<SubdPanel {...props({ panel: pn })} />);
    fireEvent.click(q(container, '[data-act="mirror"]'));
    expect(pn.onMirror).toHaveBeenCalledWith(true);
    fireEvent.click(q(container, '[data-act="rebuild"]'));
    expect(pn.onRebuild).toHaveBeenCalled();
    expect(container.querySelector('[data-testid="subd-rebuild-warning"]')!.textContent).toMatch(/Edits you make to the cage afterwards are lost/);
  });
  it('after hand edits the warning says they will be lost, and an armed button asks to replace them', () => {
    const { container } = render(<SubdPanel {...props({ panel: panel({ edited: true, armed: true }) })} />);
    expect(container.querySelector('[data-testid="subd-rebuild-warning"]')!.textContent).toMatch(/edited by hand.*your edits are lost/);
    expect(q(container, '[data-act="rebuild"]').textContent).toMatch(/Replace my edits/);
  });
  it('the card shows how far the surface misses the section points, and the notes about the sections, only when the cage is as the sections give it', () => {
    const r = { faces: 12, exactFaces: 12, fromSections: true };
    const a = render(<SubdPanel {...props({ panel: panel({ report: r, residual: 0.5, sectionNotes: ['The start of Rear is 24 mm away from the start of Front.'] }) })} />);
    expect(a.container.querySelector('[data-testid="subd-residual"]')!.textContent).toContain('up to 0.5 mm');
    expect(a.container.querySelector('[data-testid="subd-section-note"]')!.textContent).toContain('Rear');
    const b = render(<SubdPanel {...props({ panel: panel({ report: r, residual: null, sectionNotes: [] }) })} />);
    expect(b.container.querySelector('[data-testid="subd-residual"]')).toBeNull();
    expect(b.container.querySelector('[data-testid="subd-section-note"]')).toBeNull();
  });
  it('the side is offered only with a thickness; the report shows measured numbers and the plain limits, never smooth or exact claims for approximations', () => {
    const r = { faces: 280, exactFaces: 256, normalDeviation: 0.0004, thicknessMin: 1.86, thicknessMax: 2.0, thickness: 2, fromSections: true };
    const sheet = render(<SubdPanel {...props({ panel: panel({ report: r }) })} />);
    expect(sheet.container.querySelector('select[aria-label="Skin on"]')).toBeNull();
    expect(sheet.container.textContent).not.toMatch(/Thickness measured/);
    sheet.unmount();
    const { container } = render(<SubdPanel {...props({ panel: panel({ thickness: '2', report: r }) })} />);
    const text = container.querySelector('[data-testid="subd-report"]')!.textContent!;
    expect(text).toMatch(/280 faces, 256 exact/);
    expect(text).toMatch(/Shape error along the surface normal: up to 4\.0e-4 mm/);
    expect(text).toMatch(/Thickness measured from 1\.86 to 2(\.0)? mm \(set 2 mm\)/);
    expect(text).toMatch(/measured, not guaranteed/);
    const even = render(<SubdPanel {...props({ panel: panel({ thickness: '2', report: { ...r, thicknessMin: 2, thicknessMax: 2 } }) })} />);
    expect(even.container.querySelector('[data-testid="subd-report"]')!.textContent).toMatch(/Thickness measured: 2 mm \(set 2 mm\)/);
    expect(text).toMatch(/matched to the sections at their points only/);
    expect(text).toMatch(/up to about 8 % thinner/);
    expect(text).not.toMatch(/perfect|guaranteed smooth|exactly smooth/i);
  });
  it('says why the mirror cannot be turned on', () => {
    const { container } = render(<SubdPanel {...props({ panel: panel({ mirrorProblem: 'the half cage crosses the symmetry plane' }) })} />);
    expect(container.querySelector('[data-testid="subd-mirror-problem"]')!.textContent).toContain('crosses the symmetry plane');
    expect((q(container, '[data-act="mirror"]') as unknown as HTMLInputElement).disabled).toBe(true);
  });
  it('says when the mirror image will stand apart, and shows an even thickness range as one number', () => {
    const { container } = render(<SubdPanel {...props({ panel: panel({ mirror: true, mirrorApart: true, thickness: '2', report: { faces: 4, exactFaces: 4, thicknessMin: 1.996, thicknessMax: 2.004, thickness: 2, fromSections: true } }) })} />);
    expect(container.querySelector('[data-testid="subd-mirror-apart"]')!.textContent).toContain('stands apart as a second panel');
    expect(container.querySelector('[data-testid="subd-report"]')!.textContent).toMatch(/Thickness measured: 2 mm \(set 2 mm\)/);
    const off = render(<SubdPanel {...props({ panel: panel({ mirror: false, mirrorApart: true }) })} />);
    expect(off.container.querySelector('[data-testid="subd-mirror-apart"]')).toBeNull();
  });
  it('switches the View display mode between Both, Cage and Skin', () => {
    const onDisplay = vi.fn();
    const { container } = render(<SubdPanel {...props({ display: 'both', onDisplay })} />);
    expect(q(container, '[data-display="both"]').getAttribute('aria-checked')).toBe('true');
    fireEvent.click(q(container, '[data-display="cage"]'));
    fireEvent.click(q(container, '[data-display="skin"]'));
    expect(onDisplay.mock.calls).toEqual([['cage'], ['skin']]);
  });
  it('offers Shrinkwrap to mesh with offset and Slide on mesh / Soft radius when configured', () => {
    const onRun = vi.fn();
    const onOffset = vi.fn();
    const onSoftRadius = vi.fn();
    const onSlideOnMesh = vi.fn();
    const { container } = render(<SubdPanel {...props({ softRadius: '25', onSoftRadius, slideOnMesh: false, onSlideOnMesh, shrinkwrap: { offset: '0', onOffset, onRun } })} />);
    fireEvent.click(q(container, '[data-act="shrinkwrap"]'));
    expect(onRun).toHaveBeenCalledTimes(1);
    fireEvent.click(q(container, '[data-act="slide-mesh"]'));
    expect(onSlideOnMesh).toHaveBeenCalledWith(true);
  });
  it('the crease Weight shows the shared weight, a dash for mixed edges, and commits once on release', () => {
    const onWeight = vi.fn();
    const { container, rerender } = render(<SubdPanel {...props({ mode: 'edge', canCrease: true, weight: 0.5, onWeight })} />);
    const r = container.querySelector('.subd-weight input') as HTMLInputElement;
    expect(container.querySelector('[data-testid="subd-weight"]')!.textContent).toBe('0.50');
    fireEvent.input(r, { target: { value: '0.75' } });
    expect(container.querySelector('[data-testid="subd-weight"]')!.textContent).toBe('0.75');
    expect(onWeight).not.toHaveBeenCalled();
    fireEvent.change(r, { target: { value: '0.75' } });
    expect(onWeight).toHaveBeenCalledWith(0.75);
    rerender(<SubdPanel {...props({ mode: 'edge', canCrease: true, weight: null, onWeight })} />);
    expect(container.querySelector('[data-testid="subd-weight"]')!.textContent).toBe('–');
    rerender(<SubdPanel {...props({ mode: 'edge', canCrease: false, weight: null, onWeight })} />);
    expect((container.querySelector('.subd-weight input') as HTMLInputElement).disabled).toBe(true);
  });
  it('a SubD solid or an unmirrored sheet has a Mirror half section (plane, button, and why it cannot); a mirrored panel does not', () => {
    const onRun = vi.fn(), onPlane = vi.fn();
    const { container, rerender } = render(<SubdPanel {...props({ half: { plane: 'xz', onPlane, onRun, problem: null } })} />);
    fireEvent.click(q(container, '[data-act="halfmirror"]'));
    expect(onRun).toHaveBeenCalledTimes(1);
    fireEvent.change(container.querySelector('[data-path="halfPlane"]') as HTMLSelectElement, { target: { value: 'yz' } });
    expect(onPlane).toHaveBeenCalledWith('yz');
    expect(container.querySelector('[data-testid="subd-half-problem"]')).toBeNull();
    rerender(<SubdPanel {...props({ half: { plane: 'xz', onPlane, onRun, problem: 'The cage does not cross the plane.' } })} />);
    expect(container.querySelector('[data-testid="subd-half-problem"]')!.textContent).toContain('does not cross');
    const panel = render(<SubdPanel {...props({ half: { plane: 'xz', onPlane, onRun, problem: null }, panel: { mirror: true, plane: 'xz', onMirror: vi.fn(), onPlane: vi.fn(), mirrorProblem: null, thickness: '0', onThickness: vi.fn(), side: 'back', onSide: vi.fn(), onRelaxThickness: vi.fn(), canRebuild: false, sectionNotes: [], residual: null, edited: false, armed: false, rebuildProblem: null, onRebuild: vi.fn() } as never })} />).container;
    expect(panel.querySelector('[data-act="halfmirror"]')).toBeNull();
  });
  it('Edges mode has Select loop and Select ring, off until an edge is picked', () => {
    const onGrow = vi.fn();
    const off = render(<SubdPanel {...props({ mode: 'edge', onGrow, canGrow: false })} />).container;
    expect(q(off, '[data-act="grow-ring"]').disabled).toBe(true);
    const on = render(<SubdPanel {...props({ mode: 'edge', onGrow, canGrow: true })} />).container;
    fireEvent.click(q(on, '[data-act="grow-ring"]')); fireEvent.click(q(on, '[data-act="grow-loop"]'));
    expect(onGrow.mock.calls).toEqual([['ring'], ['loop']]);
    expect(render(<SubdPanel {...props({ mode: 'point', onGrow, canGrow: true })} />).container.querySelector('[data-act="grow-ring"]')).toBeNull();
  });
  it('Select creased and Delete faces are on the card, off with a reason until there is something to act on', () => {
    const onCreased = vi.fn(), onDelete = vi.fn();
    const e = render(<SubdPanel {...props({ mode: 'edge', onGrow: vi.fn(), onCreased, canCreased: false })} />).container;
    expect(q(e, '[data-act="select-creased"]').disabled).toBe(true);
    expect(q(e, '[data-act="select-creased"]').title).toMatch(/no creased edges/);
    const e2 = render(<SubdPanel {...props({ mode: 'edge', onGrow: vi.fn(), onCreased, canCreased: true })} />).container;
    fireEvent.click(q(e2, '[data-act="select-creased"]'));
    expect(onCreased).toHaveBeenCalledTimes(1);
    const f = render(<SubdPanel {...props({ mode: 'face', onDelete, canDelete: false })} />).container;
    expect(q(f, '[data-act="delete-faces"]').disabled).toBe(true);
    const f2 = render(<SubdPanel {...props({ mode: 'face', onDelete, canDelete: true, deleteProblem: 'face 3 is used by F7' })} />).container;
    fireEvent.click(q(f2, '[data-act="delete-faces"]'));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(f2.querySelector('[data-testid="subd-delete-problem"]')!.textContent).toContain('F7');
  });
});

