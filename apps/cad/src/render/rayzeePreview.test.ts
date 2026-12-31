// The overlay canvas keeps its picture until there is another one to draw: setting a canvas's size clears it.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { RayzeePreview, type PreviewSnapshot } from './rayzeePreview';

const h = vi.hoisted(() => ({ size: [4, 2] as [number, number], load: async (): Promise<void> => {} }));
vi.mock('rayzee', () => ({ configureAssets: () => {}, openHeadless: async () => ({
  loadEnvironment: async () => {}, loadModel: () => h.load(), setCanvasSize: () => {}, settings: { setMany: () => {} },
  camera: { up: { set: () => {} }, position: { set: () => {} }, lookAt: () => {}, updateProjectionMatrix: () => {}, updateMatrixWorld: () => {}, setViewOffset: () => {} },
  renderFrames: async () => {}, runFinalDenoise: async () => {},
  renderToBuffer: async () => ({ width: h.size[0], height: h.size[1], data: new Uint8Array(h.size[0] * h.size[1] * 4) }),
}) }));
vi.mock('./gpuSupport', () => ({ webgpuAvailable: async () => true }));

const snap = (width: number, height: number, modelKey: string): PreviewSnapshot => ({ glb: new Uint8Array(), camera: { pos: [1, 1, 1], target: [0, 0, 0], zoom: 1, ortho: false }, up: 'z', width, height, offset: [0, 0], groundY: 0, modelKey, samples: 1 });

describe('the preview canvas', () => {
  beforeAll(() => {
    vi.stubGlobal('ImageData', class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} });
    URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = () => {};
    HTMLCanvasElement.prototype.getContext = (() => ({ putImageData: () => {} })) as never;
  });
  it('is not cleared while a picture of another size is being made, and a kept picture comes back at its own size', async () => {
    const host = document.createElement('div'), p = new RayzeePreview(host);
    await p.start(4, 2);
    const canvas = host.querySelector('canvas')!;
    await p.render(snap(4, 2, 'still'));
    const putBack = p.keepFrame();
    let loaded!: () => void;
    h.load = () => new Promise<void>((r) => { loaded = r; }); h.size = [8, 6];
    const video = p.render(snap(8, 6, 'video'));
    expect([canvas.width, canvas.height]).toEqual([4, 2]);
    loaded(); await video;
    expect([canvas.width, canvas.height]).toEqual([8, 6]);
    putBack();
    expect([canvas.width, canvas.height]).toEqual([4, 2]);
  });
});
