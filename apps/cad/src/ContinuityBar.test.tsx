import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { ContinuityBar, markerPercent } from './ContinuityBar';
import { DEFAULT_TOL, type ContEdge } from './continuity';
import { EMPTY_VIEW, type ContView } from './continuityState';
import './i18n';

afterEach(cleanup);
const edge = (max: Array<number | null>, status: ContEdge['status'] = 'ok'): ContEdge => ({ key: 'A|B#0', faces: ['A', 'B'], kind: 'judged', status, length: 10, max, worst: null, samples: [] });
const view = (edges: ContEdge[], over: Partial<ContView> = {}): ContView => ({ state: 'ok', kind: 'edge', edges, tol: DEFAULT_TOL, required: 'G2', ...over });
const bar = (v: ContView, over: Record<string, unknown> = {}) => render(<ContinuityBar view={v} required="G2" whole={false} onRequired={() => {}} onWhole={() => {}} onClose={() => {}} {...over} />);

describe('ContinuityBar', () => {
  it('shows a hint until something usable is picked', () => {
    bar(EMPTY_VIEW);
    expect(screen.getByTestId('continuity-bar').textContent).toMatch(/Pick an edge, two faces or one face/);
    expect(screen.queryByTestId('continuity-badge')).toBeNull();
  });
  it('shows a meter per level with the value and the tolerance mark, and the achieved level as a badge', () => {
    bar(view([edge([0.005, 0.05, 0.4, null], 'fail')]));
    expect(screen.getByTestId('continuity-badge').textContent).toBe('G1');
    expect(screen.getByTestId('continuity-badge').className).toContain('bad');
    const meters = screen.getAllByRole('meter');
    expect(meters.map((m) => m.getAttribute('aria-label'))).toEqual(['Gap', 'Tangent angle', 'Curvature difference']);
    expect(meters[0].getAttribute('aria-valuetext')).toBe('0.005 mm');
    expect(meters[1].getAttribute('aria-valuetext')).toBe('0.050 °');
    expect(meters[2].getAttribute('aria-valuetext')).toBe('40.00 %');
    expect(Number(meters[0].getAttribute('aria-valuenow'))).toBeCloseTo(0.5);
    expect(Number(meters[2].getAttribute('aria-valuenow'))).toBe(2);   // clamped at twice the tolerance
  });
  it('a smooth edge is G2 and green', () => {
    bar(view([edge([0.001, 0.01, 0.01, null])]));
    expect(screen.getByTestId('continuity-badge').textContent).toBe('G2');
    expect(screen.getByTestId('continuity-badge').className).toContain('good');
  });
  it('says so for a sharp corner, no edge and an error; and counts several edges', () => {
    bar(view([{ ...edge([null, null, null, null], null), kind: 'corner' }]));
    expect(screen.getByTestId('continuity-bar').textContent).toMatch(/sharp corner/i);
    cleanup(); bar(view([], { state: 'none' }));
    expect(screen.getByTestId('continuity-bar').textContent).toMatch(/No edge to measure/);
    cleanup(); bar(view([], { state: 'error' }));
    expect(screen.getByTestId('continuity-bar').textContent).toMatch(/could not be measured/);
    cleanup(); bar(view([edge([0, 0, 0.01, null]), { ...edge([0, 0, 0.3, null]), key: 'A|C#1' }]));
    expect(screen.getByTestId('continuity-bar').textContent).toMatch(/worst of 2 edges/i);
  });
  it('the level choice, the whole-body switch and the close button call back', () => {
    const onRequired = vi.fn(), onWhole = vi.fn(), onClose = vi.fn();
    bar(EMPTY_VIEW, { onRequired, onWhole, onClose });
    fireEvent.change(screen.getByLabelText('Needed'), { target: { value: 'G1' } });
    expect(onRequired).toHaveBeenCalledWith('G1');
    fireEvent.click(screen.getByLabelText('Whole body'));
    expect(onWhole).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByLabelText('Close the continuity check'));
    expect(onClose).toHaveBeenCalled();
  });
  it('the marker sits at the ratio over twice the tolerance, clamped', () => {
    expect(markerPercent(0)).toBe(0); expect(markerPercent(1)).toBe(50); expect(markerPercent(2)).toBe(100); expect(markerPercent(30)).toBe(100); expect(markerPercent(-1)).toBe(0);
  });
  it('says "not measured" for a level the kernel did not measure, with no meter and no marker', () => {
    bar(view([edge([0.005, 0.05, null, null])]));
    expect(screen.getAllByRole('meter').map((m) => m.getAttribute('aria-label'))).toEqual(['Gap', 'Tangent angle']);
    const row = screen.getByTestId('continuity-bar').querySelector('[data-metric="curvature"]')!;
    expect(row.textContent).toMatch(/not measured/);
    expect(screen.getByTestId('continuity-badge').textContent).toBe('G1');
  });
});
