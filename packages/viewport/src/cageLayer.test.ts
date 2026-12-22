// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CageLayer } from './cageLayer';
import type { CageShape, Vec3 } from './cage';

// a flat view: x to the right, y up, 10 px per unit about (100, 100), looking down -z
const cube: CageShape = {
  points: [[-1, -1, -1], [1, -1, -1], [-1, 1, -1], [1, 1, -1], [-1, -1, 1], [1, -1, 1], [-1, 1, 1], [1, 1, 1]],
  faces: [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]],
};
const project = (p: Vec3): [number, number] => [100 + 10 * p[0], 100 - 10 * p[1]];
const ray = (x: number, y: number) => ({ origin: [(x - 100) / 10, (100 - y) / 10, 50] as Vec3, dir: [0, 0, -1] as Vec3 });
const ev = (type: string, x: number, y: number, extra: Record<string, unknown> = {}) => new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true, ...extra });

const setup = () => {
  const dom = document.createElement('canvas');
  const sink = { pick: vi.fn(), miss: vi.fn(), drag: { move: vi.fn(), end: vi.fn(), cancel: vi.fn() } };
  const layer = new CageLayer(dom, project, () => {}, ray);
  layer.set(cube, sink, 'point');
  return { dom, sink, layer };
};
const layers: CageLayer[] = [];
afterEach(() => { for (const l of layers.splice(0)) l.dispose(); });

describe('dragging cage points with the mouse', () => {
  it('a press picks the point, a drag past the threshold moves it in the view plane, the release commits once with the total move', async () => {
    const { dom, sink, layer } = setup(); layers.push(layer);
    dom.dispatchEvent(ev('pointerdown', 110, 90));   // point 7 at (1, 1, 1) -> (110, 90)
    expect(sink.pick).toHaveBeenCalledTimes(1);
    window.dispatchEvent(ev('pointermove', 112, 90));   // 2 px: below the threshold, nothing yet
    expect(sink.drag.move).not.toHaveBeenCalled();
    window.dispatchEvent(ev('pointermove', 140, 70));   // 3 units right, 2 up
    expect(sink.drag.move).toHaveBeenCalled();
    const last = sink.drag.move.mock.calls.at(-1)!;
    expect(last[0]).toEqual([7]);
    expect(last[1][0]).toBeCloseTo(3); expect(last[1][1]).toBeCloseTo(2); expect(last[1][2]).toBeCloseTo(0);
    window.dispatchEvent(ev('pointerup', 140, 70));
    await Promise.resolve();
    expect(sink.drag.end).toHaveBeenCalledTimes(1);
    expect(sink.drag.end.mock.calls[0][0]).toEqual([7]);
    expect(sink.drag.end.mock.calls[0][1][0]).toBeCloseTo(3);
    expect(sink.drag.cancel).not.toHaveBeenCalled();
  });
  it('a second press on the same thing within the double-click time goes to double; a later one or another point is an ordinary press', () => {
    const { dom, sink, layer } = setup(); layers.push(layer);
    const double = vi.fn(); layer.set(cube, { ...sink, double }, 'point');
    const now = vi.spyOn(performance, 'now');
    const press = (x: number, y: number, at: number) => { now.mockReturnValue(at); dom.dispatchEvent(ev('pointerdown', x, y)); window.dispatchEvent(ev('pointerup', x, y)); };
    press(110, 90, 1000); press(110, 90, 1200);
    expect(sink.pick).toHaveBeenCalledTimes(1);
    expect(double).toHaveBeenCalledTimes(1);
    expect(double.mock.calls[0]![0]).toEqual({ kind: 'point', index: 7 });
    press(110, 90, 3000); press(110, 90, 4000);           // too slow: no double
    press(90, 90, 4100);                                  // another point: no double
    expect(double).toHaveBeenCalledTimes(1);
    now.mockRestore();
  });
  it('a press and release that never moved is a pick, not an edit', () => {
    const { dom, sink, layer } = setup(); layers.push(layer);
    dom.dispatchEvent(ev('pointerdown', 110, 90));
    window.dispatchEvent(ev('pointerup', 110, 90));
    expect(sink.pick).toHaveBeenCalledTimes(1);
    expect(sink.drag.end).not.toHaveBeenCalled();
  });
  it('holding X keeps the move on the X axis; Escape cancels with no edit', () => {
    const { dom, sink, layer } = setup(); layers.push(layer);
    dom.dispatchEvent(ev('pointerdown', 110, 90));
    window.dispatchEvent(ev('pointermove', 140, 60));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true, cancelable: true }));
    const onX = sink.drag.move.mock.calls.at(-1)![1];
    expect(onX[1]).toBeCloseTo(0); expect(onX[2]).toBeCloseTo(0); expect(Math.abs(onX[0])).toBeGreaterThan(0);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(sink.drag.cancel).toHaveBeenCalledTimes(1);
    window.dispatchEvent(ev('pointerup', 140, 60));
    expect(sink.drag.end).not.toHaveBeenCalled();
  });
  it('a press that misses the cage tells the sink and starts no drag', () => {
    const { dom, sink, layer } = setup(); layers.push(layer);
    dom.dispatchEvent(ev('pointerdown', 20, 180));
    expect(sink.miss).toHaveBeenCalledTimes(1);
    window.dispatchEvent(ev('pointermove', 60, 150));
    expect(sink.drag.move).not.toHaveBeenCalled();
  });
});

describe('box select over the cage', () => {
  it('hands what is inside the box to the sink, a window to the right and a crossing box to the left; nothing without a box handler', () => {
    const { dom, sink, layer } = setup(); layers.push(layer);
    const box = vi.fn(); layer.set(cube, { ...sink, box }, 'point');
    layer.boxSelect({ x0: 0, y0: 0, x1: 200, y1: 200 }, false);
    expect(box).toHaveBeenCalledTimes(1);
    expect(box.mock.calls[0]![0].points.length).toBe(8);
    expect(box.mock.calls[0]![1]).toBe(false);
    layer.boxSelect({ x0: 200, y0: 200, x1: 0, y1: 0 }, true);
    expect(box.mock.calls[1]![1]).toBe(true);
    layer.set(cube, sink, 'point');
    layer.boxSelect({ x0: 0, y0: 0, x1: 200, y1: 200 }, false);
    expect(box).toHaveBeenCalledTimes(2);
    void dom;
  });
  it('in Box select mode a press on empty space is left to the viewport (the cage does not clear the selection)', () => {
    const { dom, sink, layer } = setup(); layers.push(layer);
    layer.boxMode = true;
    dom.dispatchEvent(ev('pointerdown', 400, 400));
    expect(sink.miss).not.toHaveBeenCalled();
    layer.boxMode = false;
    dom.dispatchEvent(ev('pointerdown', 400, 400));
    expect(sink.miss).toHaveBeenCalledTimes(1);
  });
});
