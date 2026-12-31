// A video draws its frames where the still was. When it ends, or is cancelled, the finished still must be on screen again: hiding the
// overlay there showed the plain CAD view with a spinner until the picture had been traced a second time.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/preact';
import { PhotoPreview } from './PhotoPreview';
import { photoPreviewOn, setPhotoPreview, videoProgress, videoRequest } from './photoSettings';
import { ClipError } from '../motion/exportClip';
import '../i18n';

const h = vi.hoisted(() => ({ log: [] as string[], film: async (): Promise<void> => {} }));
vi.mock('./rayzeePreview', () => ({ RayzeePreview: class {
  onStatus: ((s: unknown) => void) | null = null;
  async start() { return true; }
  async render(s: { samples: number }) { h.log.push('render'); this.onStatus?.({ phase: 'done', spp: s.samples }); }
  invalidate() { h.log.push('hide'); }
  cancel() { h.log.push('stop'); }
  keepFrame() { return () => { h.log.push('put back'); }; }
  async framePng() { return null; }
  dispose() {}
} }));
vi.mock('./filmVideo', () => ({ filmVideo: async () => { h.log.push('film'); await h.film(); } }));
vi.mock('../appContext', () => ({
  app: { viewport: { setPickIntercept: () => {}, safeInsetsNow: () => ({ left: 0, right: 0, top: 0, bottom: 0 }), surfaceAt: () => null, getUpAxis: () => 'z', cameraState: () => ({ pos: [1, 1, 1], target: [0, 0, 0], zoom: 1, ortho: false }) } },
  asmState: { hidden: { value: [] }, explode: { value: 0 } }, bodyRowsFor: () => [], controller: { document: () => ({ name: 'p' }), importedLook: () => null },
  lookStore: { look: { value: {} }, hidden: { value: [] } }, motionState: { pose: { value: null } }, platform: {}, pluginJointValues: { value: null }, renderMeshNow: () => null, store: { notify: () => {} },
}));
vi.mock('../onlineRuntime', () => ({ library: {}, online: { value: { enabled: false } } }));
vi.mock('../look', () => ({ effectiveAppearance: () => ({}) }));
vi.mock('../materials', () => ({ appearanceOfMaterial: () => ({}) }));
vi.mock('../meshes/meshDoc', () => ({ meshesOf: () => [] }));
vi.mock('../meshes/meshExport', () => ({ refRenderBodies: () => [] }));
vi.mock('../bodies', () => ({ splitBodies: () => [] }));
vi.mock('./previewTextures', () => ({ withPartTexture: (r: unknown) => r, withPreviewTextures: async (b: unknown) => b }));
vi.mock('./viewLooks', () => ({ applyPartAppearance: (r: unknown) => r, viewFaceLooks: () => [] }));
vi.mock('./renderInput', () => ({ renderInputOf: () => ({ glb: new Uint8Array(), box: { min: [0, 0, 0], max: [1, 1, 1] } }) }));

const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const film = async () => { videoRequest.value = { source: 'turntable', seconds: 1, fps: 12, long: 1280, format: 'webm' }; await wait(1000); };
const q = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLButtonElement;

async function traced() {
  const host = document.createElement('div');
  render(<PhotoPreview host={{ current: host }} matColour={false} />);
  act(() => setPhotoPreview(true));
  await wait(1500);
  expect(h.log.filter((x) => x === 'render')).toHaveLength(1);
  h.log.length = 0;
}

describe('the picture after a video', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'] }); h.log.length = 0; h.film = async () => {}; });
  afterEach(() => { setPhotoPreview(false); cleanup(); vi.useRealTimers(); });

  it('is the finished still again at once, never hidden and not traced a second time', async () => {
    await traced();
    await film();
    expect(h.log).toEqual(['film', 'put back']);
    expect(photoPreviewOn.value).toBe(true);
    expect(q('photo-indicator').dataset.state).toBe('ready');
  });
  it('is the same after Cancel', async () => {
    await traced();
    h.film = async () => { throw new ClipError('cancelled', 'x'); };
    await film();
    expect(h.log).toEqual(['film', 'put back']);
    expect(q('photo-indicator').dataset.state).toBe('ready');
  });
  it('that was not finished yet is traced after the video without the overlay being hidden again', async () => {
    render(<PhotoPreview host={{ current: document.createElement('div') }} matColour={false} />);
    act(() => setPhotoPreview(true));
    await wait(50);
    expect(h.log).toEqual(['hide']);   // the first tick: nothing traced yet
    await film();
    expect(h.log).toEqual(['hide', 'film', 'render']);
  });
  it('comes back on Cancel without waiting for the frame being traced', async () => {
    await traced();
    let end!: () => void;
    h.film = () => new Promise<void>((_, no) => { end = () => no(new ClipError('cancelled', 'x')); });
    await film();
    videoRequest.value = null;   // what the Cancel button does
    expect(h.log).toEqual(['film', 'stop']);
    end(); await wait(500);
  });
  it('stays busy, with nothing to save, between the video frames', async () => {
    await traced();
    let end!: () => void;
    h.film = () => new Promise<void>((r) => { end = r; });
    await film();
    act(() => { videoProgress.value = { phase: 'write', done: 0, of: 12 }; });
    expect(q('photo-indicator').dataset.state).toBe('busy');
    expect(q('photo-save').disabled).toBe(true);
    end(); await wait(500);
  });
});
