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
