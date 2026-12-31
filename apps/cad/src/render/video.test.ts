import { describe, expect, it, vi } from 'vitest';
import { renderVideo, turntableCamera, videoFrames, videoSize, type VideoDeps } from './video';

const cam = { pos: [0, -1000, 500] as [number, number, number], target: [0, 0, 0] as [number, number, number], zoom: 1, ortho: false };

describe('turntable camera', () => {
  it('goes round the target about the up axis, keeping height and distance', () => {
    const q = turntableCamera(cam, 'z', 90);
    expect(q.pos.map(Math.round).map((v) => v + 0)).toEqual([1000, 0, 500]);
    expect(q.target).toEqual(cam.target);
    expect(turntableCamera({ ...cam, pos: [0, 500, 1000] }, 'y', 90).pos.map(Math.round)).toEqual([1000, 500, 0]);
    expect(turntableCamera(cam, 'z', 360).pos.map(Math.round).map((v) => v + 0)).toEqual([0, -1000, 500]);
  });
  it('keeps the shape of the view, with even sides', () => {
    expect(videoSize(1400, 700, 1280)).toEqual([1280, 640]);
    expect(videoSize(600, 901, 1920)).toEqual([1278, 1920]);
  });
  it('asks for a frame for every step, at least two', () => {
    expect(videoFrames(6, 12)).toBe(72);
    expect(videoFrames(0, 12)).toBe(2);
  });
});

/** Browser stand-ins that write down what happens, in order. */
function deps(log: string[], supports = true): VideoDeps {
  const rec = { ondata: null as ((b: Blob) => void) | null, onstop: null as (() => void) | null,
    start: () => { log.push('record'); }, stop: () => { log.push('stop'); rec.ondata?.(new Blob(['v'])); rec.onstop?.(); } };
  const names = new WeakMap<Blob, string>();   // jsdom's Blob cannot be read back
  return {
    render: async (i) => { log.push(`render ${i}`); const b = new Blob([`f${i}`], { type: 'image/png' }); names.set(b, `f${i}`); return b; },
    draw: async (b) => { log.push(`draw ${names.get(b)}`); },
    recorder: () => rec, supports: () => supports,
    decode: async () => ({ width: 1, height: 1, data: new Uint8ClampedArray(4) }),
    bytes: async () => new Uint8Array(1), sleep: async () => {},
    save: async (n) => { log.push(`save ${n}`); },
  };
}

describe('path-traced video', () => {
  it('renders every frame before recording starts, then plays them into the recorder at speed', async () => {
    const log: string[] = [];
    const sleep = vi.fn(async () => {});
    expect(await renderVideo('webm', 'Bracket', 3, 12, { ...deps(log), sleep })).toBe('Bracket.webm');
    expect(log).toEqual(['render 0', 'render 1', 'render 2', 'draw f0', 'record', 'draw f0', 'draw f1', 'draw f2', 'stop', 'save Bracket.webm']);
    expect(sleep).toHaveBeenCalledWith(1000 / 12);
  });
  it('says at once when this browser cannot write the format, before an hour of rendering', async () => {
    const log: string[] = [];
    await expect(renderVideo('mp4', 'a', 3, 12, deps(log, false))).rejects.toMatchObject({ code: 'mp4Unsupported' });
    expect(log).toEqual([]);
  });
  it('writes PNG frames without any recorder', async () => {
    const log: string[] = [];
    expect(await renderVideo('png', 'a', 2, 12, deps(log, false))).toBe('a.zip');
    expect(log.filter((l) => l.startsWith('render'))).toHaveLength(2);
  });
  it('stops rendering when cancelled, and saves nothing', async () => {
    const log: string[] = [];
    let n = 0;
    await expect(renderVideo('webm', 'a', 5, 12, { ...deps(log), cancelled: () => ++n > 2 })).rejects.toMatchObject({ code: 'cancelled' });
    expect(log).toEqual(['render 0', 'render 1']);
  });
});
