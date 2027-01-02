import { describe, expect, it, vi } from 'vitest';
import { frameFirstSolid } from './firstView';

const sketch = { id: 'F1', type: 'sketch' }, ext = { id: 'F2', type: 'extrude' };
const view = (now: string | null) => ({ standardViewNow: () => now, homeView: vi.fn(), fit: vi.fn() });
const run = (features: Array<{ id: string; type: string }>, id: string, v: ReturnType<typeof view>, opened: string | null = v.standardViewNow(), busy = false) => { frameFirstSolid(features, id, () => v as never, { opened: opened as never, busy: () => busy }, (f) => f()); return v; };

describe('the view after the first solid is confirmed (it stayed top-down and filled past the screen)', () => {
  it('turns to the home view from the head-on view the sketch left', () => {
    expect(run([sketch, ext], 'F2', view('top')).homeView).toHaveBeenCalled();
  });
  it('only refits a view the user chose themselves', () => {
    for (const now of [null, 'iso']) {
      const v = run([sketch, ext], 'F2', view(now));
      expect(v.homeView).not.toHaveBeenCalled();
      expect(v.fit).toHaveBeenCalled();
    }
  });
  it('leaves the view alone for any later feature, and for a sketch or plane', () => {
    for (const [fs, id] of [[[sketch, ext, { id: 'F3', type: 'fillet' }], 'F3'], [[sketch], 'F1'], [[{ id: 'P', type: 'plane' }], 'P']] as const) {
      const v = run([...fs], id, view('top'));
      expect(v.homeView).not.toHaveBeenCalled();
      expect(v.fit).not.toHaveBeenCalled();
    }
  });
  it('does not turn a sketch or panel opened in the meantime', () => {
    const v = run([sketch, ext], 'F2', view('top'), 'top', true);
    expect(v.homeView).not.toHaveBeenCalled();
    expect(v.fit).not.toHaveBeenCalled();
  });
  it('keeps a view picked while the panel was open', () => {
    const v = run([sketch, ext], 'F2', view('right'), 'top');
    expect(v.homeView).not.toHaveBeenCalled();
    expect(v.fit).toHaveBeenCalled();
  });
});
