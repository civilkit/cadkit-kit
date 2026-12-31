import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/preact';
import { RenderPanel } from './RenderPanel';
import { ownEnv, photoPart, photoSettings, resetPhotoSettings, setPhotoPreview, setPhotoSettings, videoProgress, videoRequest } from './photoSettings';
import type { BodyRow } from '../bodies';
import '../i18n';

vi.mock('../appContext', () => ({ lookStore: { look: { value: {} } } }));   // the real one starts the kernel worker

afterEach(() => { cleanup(); setPhotoPreview(false); });

const row = (key: string, name: string): BodyRow => ({ key, name, named: true, faces: [key], edges: [], origin: null, volume: 100, look: { color: '#ff0000' }, hidden: false });
const rows = [row('a', 'Pin 1'), row('b', 'Pin 2'), row('c', 'Plate')];
const parts = (onLook = vi.fn()) => ({ rows, areas: () => new Map([['a', 5], ['b', 5], ['c', 9]]), onLook });
const q = (c: Element, id: string) => c.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

describe('the clicked part in Rendering properties', () => {
  it('asks for a click while the preview is on and nothing is picked, and says nothing while it is off', () => {
    const off = render(<RenderPanel parts={parts()} />);
    expect(q(off.container, 'rprops-part-hint')).toBeNull();
    cleanup();
    setPhotoPreview(true);
    const on = render(<RenderPanel parts={parts()} />);
    expect(q(on.container, 'rprops-part-hint')!.textContent).toContain('Click a part');
  });
  it('edits the look of the picked part only', () => {
    setPhotoPreview(true); photoPart.value = 'c';
    const onLook = vi.fn();
    const r = render(<RenderPanel parts={parts(onLook)} />);
    expect(q(r.container, 'rprops-part')!.textContent).toContain('Plate');
    expect(r.container.querySelector('[data-path="allIdentical"]')).toBeNull();   // nothing else is like it
    fireEvent.input(r.container.querySelector('.body-look input[type=color]')!, { target: { value: '#00ff00' } });
    expect(onLook).toHaveBeenCalledWith(['c'], { color: '#00ff00' });
  });
  it('gives the look to every identical part at once, saying how many', () => {
    setPhotoPreview(true); photoPart.value = 'a';
    const onLook = vi.fn();
    const r = render(<RenderPanel parts={parts(onLook)} />);
    const all = r.container.querySelector('[data-path="allIdentical"] input')!;
    expect(all.parentElement!.textContent).toContain('×2');
    fireEvent.click(all);
    expect(onLook).toHaveBeenCalledWith(['a', 'b'], expect.objectContaining({ color: '#ff0000' }));
  });
  it('forgets the picked part when the preview closes', () => {
    setPhotoPreview(true); photoPart.value = 'a';
    setPhotoPreview(false);
    expect(photoPart.value).toBeNull();
  });
});

describe('the video of the render', () => {
  const open = (c: Element) => { const h = c.querySelector('.fedit-sec-head') as HTMLElement; if (!c.querySelector('[data-act$="-video"]')) fireEvent.click(h); };
  beforeEach(() => localStorage.clear());
  it('asks for a turntable with the chosen length, rate, size and file type', () => {
    setPhotoPreview(true);
    const r = render(<RenderPanel />);
    open(r.container);
    fireEvent.click(r.container.querySelector('[data-act="render-video"]')!);
    expect(videoRequest.value).toEqual({ source: 'turntable', seconds: 6, fps: 12, long: 1280, format: 'webm' });
  });
  it('offers the motion study only when there is one', () => {
    setPhotoPreview(true);
    const none = render(<RenderPanel />);
    open(none.container);
    expect((none.container.querySelector('[data-value="motion"]') as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    const some = render(<RenderPanel hasStudy />);
    open(some.container);
    fireEvent.click(some.container.querySelector('[data-value="motion"]')!);
    fireEvent.click(some.container.querySelector('[data-act="render-video"]')!);
    expect(videoRequest.value).toMatchObject({ source: 'motion' });
  });
  it('shows how far it has got, and cancels', () => {
    setPhotoPreview(true); videoRequest.value = { source: 'turntable', seconds: 6, fps: 12, long: 1280, format: 'webm' };
    videoProgress.value = { phase: 'render', done: 2, of: 72 };
    const r = render(<RenderPanel />);
    open(r.container);
    expect(r.container.textContent).toContain('Rendering frame 3 of 72');
    fireEvent.click(r.container.querySelector('[data-act="cancel-video"]')!);
    expect(videoRequest.value).toBeNull();
  });
  it('is dropped when the preview closes', () => {
    setPhotoPreview(true); videoRequest.value = { source: 'turntable', seconds: 6, fps: 12, long: 1280, format: 'webm' };
    setPhotoPreview(false);
    expect(videoRequest.value).toBeNull();
  });
});

describe('ground and your own environment', () => {
  afterEach(() => { resetPhotoSettings(); ownEnv.value = null; });
  it('picks a ground preset', () => {
    const r = render(<RenderPanel />);
    const sel = q(r.container, 'rprops-ground') as HTMLSelectElement;
    expect([...sel.options].map((o) => o.value)).toEqual(['shadow', 'none', 'white', 'dark', 'hdri']);
    fireEvent.change(sel, { target: { value: 'dark' } });
    expect(photoSettings.value.ground).toBe('dark');
    setPhotoSettings({ env: 'scene', backdropBlur: 0.6 });
    fireEvent.change(sel, { target: { value: 'hdri' } });
    expect(photoSettings.value.backdropBlur).toBe(0);
  });
  it('loads an HDRI file, lights the preview with it and lists it by name', () => {
    URL.createObjectURL = vi.fn(() => 'blob:sky'); URL.revokeObjectURL = vi.fn();
    const r = render(<RenderPanel />);
    fireEvent.change(q(r.container, 'rprops-hdri-file')!, { target: { files: [new File(['x'], 'sky.hdr')] } });
    expect(ownEnv.value).toEqual({ name: 'sky.hdr', url: 'blob:sky' });
    expect(photoSettings.value.env).toBe('file');
    expect(photoSettings.value.backdropBlur).toBe(0);   // to be seen as it is
    expect(r.container.querySelector('[data-act="load-hdri"]')).not.toBeNull();
    expect((q(r.container, 'rprops-env') as HTMLSelectElement).selectedOptions[0]!.textContent).toContain('sky.hdr');
  });
});

describe('the panel uses the shared controls', () => {
  afterEach(() => resetPhotoSettings());
  it('has no select, slider or button of its own, with a part picked and the background blur on', () => {
    setPhotoPreview(true); photoPart.value = 'c'; setPhotoSettings({ dof: true });
    const r = render(<RenderPanel parts={parts()} />);
    const bare = [...r.container.querySelectorAll('select, input[type="range"], input[type="checkbox"]')].filter((e) => !e.closest('.fedit-fld'));
    expect(bare.map((e) => e.outerHTML)).toEqual([]);
    expect([...r.container.querySelectorAll('button')].filter((b) => !/(^| )(btn|fedit[\w-]*)( |$)/.test(b.className)).map((b) => b.outerHTML)).toEqual([]);
    expect(r.container.querySelectorAll('.fedit-fld.slider').length).toBeGreaterThanOrEqual(8);   // exposure, light, blur, background blur and four of the part
  });
});
