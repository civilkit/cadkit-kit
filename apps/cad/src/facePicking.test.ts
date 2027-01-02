import { describe, it, expect, vi } from 'vitest';
import { takeFacePicking } from './facePicking';

describe('a panel waiting for a click on a face', () => {
  it('takes faces only, and puts the filter back', () => {
    const viewport = { setPickMode: vi.fn(), setAutoPick: vi.fn() }, mode = { value: 'edge' };
    const select = vi.fn();
    const back = takeFacePicking({ mode, select } as never, viewport as never, true);
    expect([mode.value, viewport.setPickMode.mock.lastCall![0], viewport.setAutoPick.mock.lastCall![0]]).toEqual(['face', 'face', false]);
    expect(select).toHaveBeenCalledWith([]);
    back();
    expect([mode.value, viewport.setPickMode.mock.lastCall![0], viewport.setAutoPick.mock.lastCall![0]]).toEqual(['edge', 'edge', true]);
  });
});
