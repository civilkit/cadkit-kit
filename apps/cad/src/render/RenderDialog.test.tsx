import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { downloadNote, RenderDialog, type GpuStill } from './RenderDialog';
import type { RenderReply, RenderRequest, RenderWorker } from './renderClient';
import type { PreviewSnapshot, PreviewStatus } from './rayzeePreview';
import '../i18n';

afterEach(cleanup);
beforeEach(() => { localStorage.clear(); URL.createObjectURL = vi.fn(() => 'blob:render'); URL.revokeObjectURL = vi.fn(); });

const input = {
  glb: new Uint8Array([1, 2, 3]), box: { min: [0, 0, 0] as [number, number, number], max: [10, 10, 10] as [number, number, number] }, triangles: 12,
  view: { pos: [10, -10, 10] as [number, number, number], target: [0, 0, 0] as [number, number, number], up: 'z' as const }, viewPx: { width: 800, height: 600 }, partName: 'Bracket', points: new Float32Array(),
};

/** A worker that keeps the request and answers when told. */
function fakeWorker() {
  const w = { sent: null as RenderRequest | null, terminated: false, onmessage: null as RenderWorker['onmessage'], onerror: null as RenderWorker['onerror'],
    postMessage(m: RenderRequest) { w.sent = m; }, terminate() { w.terminated = true; }, reply(r: RenderReply) { w.onmessage?.({ data: r }); } };
  return w;
}

/** A GPU still renderer that keeps what it is asked and answers when told (or at once). */
function fakeGpu() {
  const g: GpuStill & { started: [number, number] | null; snaps: PreviewSnapshot[]; cancelled: number; disposed: number; ok: boolean; hold: boolean; release: (() => void) | null; png: Uint8Array | null } = {
    onStatus: null as ((s: PreviewStatus) => void) | null, started: null, snaps: [], cancelled: 0, disposed: 0, ok: true, hold: false, release: null, png: new Uint8Array([137, 80, 78, 71]),
    async start(w, h) { g.started = [w, h]; return g.ok; },
    async render(s) {
      g.snaps.push(s);
      g.onStatus?.({ phase: 'loading' });
      const n = s.samples ?? 16;
      g.onStatus?.({ phase: 'progress', spp: 1, target: n });
      if (g.hold) await new Promise<void>((res) => { g.release = res; });
      g.onStatus?.({ phase: 'progress', spp: Math.min(4, n), target: n });
      g.onStatus?.({ phase: 'done', spp: n });
    },
    cancel() { g.cancelled++; g.release?.(); },
    dispose() { g.disposed++; },
    async framePng() { return g.png; },
  };
  return g;
}

describe('RenderDialog', () => {
  it('renders with the chosen settings, shows the picture and saves it as <part>-render.png', async () => {
    const w = fakeWorker(), onSave = vi.fn();
    render(<RenderDialog input={input} onSave={onSave} onClose={vi.fn()} spawn={() => w} />);
    expect(screen.getByTestId('render-estimate').textContent).toMatch(/1600 × 1200 px: roughly 3 s to 6 s \(measured on an Apple M1 laptop/);
    fireEvent.change(screen.getByTestId('render-quality'), { target: { value: 'draft' } });
    fireEvent.change(screen.getByTestId('render-bg'), { target: { value: 'transparent' } });
    fireEvent.click(screen.getByTestId('render-go'));
    expect(screen.getByTestId('render-progress')).toBeTruthy();
    expect(w.sent!.script).toContain('spp=4');
    expect(w.sent!.script).toContain('transparent=true');
    expect(w.sent!.alias).toBe('part');
    w.reply({ ok: true, png: new Uint8Array([137, 80, 78, 71]), renderMs: 10, memoryMb: 50 });
    await waitFor(() => expect(screen.getByTestId('render-img')).toBeTruthy());
    expect(w.terminated).toBe(true);
    fireEvent.click(screen.getByTestId('render-save'));
    expect(onSave).toHaveBeenCalledWith('Bracket-render.png', new Uint8Array([137, 80, 78, 71]));
  });
  it('Cancel terminates the worker and goes back to the settings; an error is shown', async () => {
    const w = fakeWorker();
    render(<RenderDialog input={input} onSave={vi.fn()} onClose={vi.fn()} spawn={() => w} />);
    fireEvent.click(screen.getByTestId('render-go'));
    fireEvent.click(screen.getByTestId('render-cancel'));
    expect(w.terminated).toBe(true);
    expect(screen.queryByTestId('render-progress')).toBeNull();
    const w2 = fakeWorker();
    cleanup();
    render(<RenderDialog input={input} onSave={vi.fn()} onClose={vi.fn()} spawn={() => w2} />);
    fireEvent.click(screen.getByTestId('render-go'));
    w2.reply({ ok: false, message: 'out of memory' });
    await waitFor(() => expect(screen.getByTestId('render-error').textContent).toContain('out of memory'));
  });
  it('warns about a part with many triangles', () => {
    render(<RenderDialog input={{ ...input, triangles: 400_000 }} onSave={vi.fn()} onClose={vi.fn()} spawn={fakeWorker} />);
    expect(screen.getByTestId('render-tris').textContent).toContain('triangles');
  });
  it('says the first render downloads the renderer, not while the check runs and not once it is in the browser', async () => {
    expect(downloadNote(null)).toBeNull();
    expect(downloadNote(true)).toBeNull();
    expect(downloadNote(false)).toMatch(/first render downloads the renderer \(about 1 MB\)/);
    const w = fakeWorker(), onFetched = vi.fn();
    render(<RenderDialog input={input} onSave={vi.fn()} onClose={vi.fn()} spawn={() => w} isCached={async () => false} onFetched={onFetched} />);
    await waitFor(() => expect(screen.getByTestId('render-download')).toBeTruthy());
    fireEvent.click(screen.getByTestId('render-go'));
    w.reply({ ok: true, png: new Uint8Array([137, 80, 78, 71]), renderMs: 10, memoryMb: 50 });
    await waitFor(() => expect(screen.getByTestId('render-img')).toBeTruthy());
    expect(onFetched).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('render-again'));
    expect(screen.queryByTestId('render-download')).toBeNull();
    cleanup();
    render(<RenderDialog input={input} onSave={vi.fn()} onClose={vi.fn()} spawn={() => w} isCached={async () => true} />);
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByTestId('render-download')).toBeNull();
  });
  it('lists Preview first and says it is a quick look that ignores the floor setting', () => {
    render(<RenderDialog input={input} onSave={vi.fn()} onClose={vi.fn()} spawn={() => fakeWorker()} isCached={async () => true} />);
    const sel = screen.getByTestId('render-quality') as HTMLSelectElement;
    expect([...sel.options].map((o) => o.value)).toEqual(['preview', 'realtime', 'draft', 'standard', 'high']);
    expect(sel.value).toBe('realtime');
    expect(screen.queryByTestId('render-preview')).toBeNull();
    fireEvent.change(sel, { target: { value: 'preview' } });
    expect(screen.getByTestId('render-preview').textContent).toMatch(/quick look, not a final render.*ignores Floor shadow/);
    expect((screen.getByTestId('render-floor') as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByTestId('render-estimate').textContent).toMatch(/roughly 1 s to 2 s/);
  });
  it('Realtime has its own note, no floor and its estimate; the script asks for the realtime engine with 8 temporal samples', () => {
    const w = fakeWorker();
    render(<RenderDialog input={input} onSave={vi.fn()} onClose={vi.fn()} spawn={() => w} isCached={async () => true} />);
    fireEvent.change(screen.getByTestId('render-quality'), { target: { value: 'realtime' } });
    expect(screen.getByTestId('render-realtime').textContent).toMatch(/fast studio look.*no floor shadow/);
    expect((screen.getByTestId('render-floor') as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByTestId('render-estimate').textContent).toMatch(/roughly 3 s to 6 s/);
    fireEvent.click(screen.getByTestId('render-go'));
    expect(w.sent!.script).toContain('render(engine="realtime", res=(1600, 1200), spp=1, taa=8,');
    expect(w.sent!.script).not.toContain('floor = plane(');
  });
  it('remembers the last settings on this device, and falls back to the defaults for a stored bad value', async () => {
    const w = fakeWorker();
    render(<RenderDialog input={input} onSave={vi.fn()} onClose={vi.fn()} spawn={() => w} isCached={async () => true} />);
    fireEvent.change(screen.getByTestId('render-quality'), { target: { value: 'standard' } });
    fireEvent.change(screen.getByTestId('render-size'), { target: { value: '1024' } });
    fireEvent.change(screen.getByTestId('render-aspect'), { target: { value: 'view' } });
    fireEvent.change(screen.getByTestId('render-bg'), { target: { value: 'transparent' } });
    fireEvent.click(screen.getByTestId('render-floor'));
    cleanup();
    render(<RenderDialog input={input} onSave={vi.fn()} onClose={vi.fn()} spawn={() => fakeWorker()} isCached={async () => true} />);
    expect((screen.getByTestId('render-quality') as HTMLSelectElement).value).toBe('standard');
    expect((screen.getByTestId('render-size') as HTMLSelectElement).value).toBe('1024');
    expect((screen.getByTestId('render-aspect') as HTMLSelectElement).value).toBe('view');
    expect((screen.getByTestId('render-bg') as HTMLSelectElement).value).toBe('transparent');
    expect((screen.getByTestId('render-floor') as HTMLInputElement).checked).toBe(false);
    localStorage.setItem('cad.render.settings', JSON.stringify({ quality: 'huge', size: 9000, aspect: 'x', background: 'x', floor: 'yes' }));
    cleanup();
    render(<RenderDialog input={input} onSave={vi.fn()} onClose={vi.fn()} spawn={() => fakeWorker()} isCached={async () => true} />);
    expect((screen.getByTestId('render-quality') as HTMLSelectElement).value).toBe('realtime');
    expect((screen.getByTestId('render-size') as HTMLSelectElement).value).toBe('1600');
    expect((screen.getByTestId('render-aspect') as HTMLSelectElement).value).toBe('4:3');
    expect((screen.getByTestId('render-bg') as HTMLSelectElement).value).toBe('studio');
    expect((screen.getByTestId('render-floor') as HTMLInputElement).checked).toBe(true);
  });

  it('with WebGPU the Render dialog uses the GPU path tracer by default: GPU qualities, GPU note, renders the still and saves it', async () => {
    const g = fakeGpu(), onSave = vi.fn();
    render(<RenderDialog input={input} onSave={onSave} onClose={vi.fn()} spawn={() => fakeWorker()} gpuSupported={async () => true} createGpu={async () => g} isCached={async () => false} />);
    await waitFor(() => expect((screen.getByTestId('render-quality') as HTMLSelectElement).value).toBe('standard'));
    const sel = screen.getByTestId('render-quality') as HTMLSelectElement;
    expect([...sel.options].map((o) => [o.value, o.textContent])).toEqual([['draft', 'Draft (8 samples)'], ['standard', 'Standard (16 samples)'], ['high', 'High (32 samples)']]);
    expect(screen.getByTestId('render-estimate').textContent).toMatch(/1600 × 1200 px · path traced on this computer's graphics card \(WebGPU\)/);
    expect(screen.getByTestId('render-engine-note').textContent).toMatch(/graphics card.*WebGPU path tracing.*look as Photo preview/);
    expect(screen.queryByTestId('render-download')).toBeNull();
    expect(screen.queryByTestId('render-realtime')).toBeNull();
    expect((screen.getByTestId('render-floor') as HTMLInputElement).disabled).toBe(false);
    fireEvent.change(sel, { target: { value: 'high' } });
    fireEvent.change(screen.getByTestId('render-bg'), { target: { value: 'transparent' } });
    g.hold = true;
    fireEvent.click(screen.getByTestId('render-go'));
    await waitFor(() => expect(screen.getByTestId('render-progress-text').textContent).toMatch(/Rendering on the GPU… 1 of 32 samples/));
    g.release?.();
    await waitFor(() => expect(screen.getByTestId('render-img')).toBeTruthy());
    expect(g.started).toEqual([1600, 1200]);
    expect(g.snaps).toHaveLength(1);
    const s = g.snaps[0];
    expect(s).toMatchObject({ width: 1600, height: 1200, samples: 32, offset: [0, 0], up: 'z', transparent: true, floorShadow: true, exposure: 1, envIntensity: 1, backdropBlur: 0.6, groundY: 0 });
    expect(s.glb).toBe(input.glb);
    expect(s.camera.pos).toHaveLength(3);   // 4:3 is framed from the view's direction, not the viewport camera itself
    expect(s.camera.pos[0]).not.toBeCloseTo(input.view.pos[0], 6);
    fireEvent.click(screen.getByTestId('render-save'));
    expect(onSave).toHaveBeenCalledWith('Bracket-render.png', new Uint8Array([137, 80, 78, 71]));
    cleanup();
    expect(g.disposed).toBe(1);
  });

  it('GPU "Same as the view" renders the viewport camera itself (orthographic through its zoom), and a failed start falls back to the processor renderer', async () => {
    const g = fakeGpu(), onSave = vi.fn();
    const viewInput = { ...input, view: { pos: [10, -12, 8] as [number, number, number], target: [1, 2, 3] as [number, number, number], up: 'y' as const, ortho: true, zoom: 2.5 } };
    render(<RenderDialog input={viewInput} onSave={onSave} onClose={vi.fn()} spawn={() => fakeWorker()} gpuSupported={async () => true} createGpu={async () => g} isCached={async () => true} />);
    await waitFor(() => expect(screen.queryByTestId('render-realtime')).toBeNull());
    fireEvent.change(screen.getByTestId('render-aspect'), { target: { value: 'view' } });
    fireEvent.change(screen.getByTestId('render-size'), { target: { value: '1024' } });
    fireEvent.change(screen.getByTestId('render-quality'), { target: { value: 'draft' } });
    fireEvent.click(screen.getByTestId('render-floor'));
    fireEvent.click(screen.getByTestId('render-go'));
    await waitFor(() => expect(screen.getByTestId('render-img')).toBeTruthy());
    expect(g.started).toEqual([1024, 768]);   // the view's shape 800 x 600, 1024 on the long side
    expect(g.snaps[0]).toMatchObject({ width: 1024, height: 768, samples: 8, floorShadow: false, transparent: false, up: 'y', camera: { pos: [10, -12, 8], target: [1, 2, 3], zoom: 2.5, ortho: true } });
    expect(screen.queryByTestId('render-ortho')).toBeNull();   // the GPU path keeps the orthographic look
    cleanup();
    localStorage.clear();
    // WebGPU said yes but the GPU renderer cannot start: the processor worker renders instead
    const bad = fakeGpu(); bad.ok = false;
    const w = fakeWorker();
    render(<RenderDialog input={input} onSave={vi.fn()} onClose={vi.fn()} spawn={() => w} gpuSupported={async () => true} createGpu={async () => bad} isCached={async () => true} />);
    await waitFor(() => expect((screen.getByTestId('render-quality') as HTMLSelectElement).value).toBe('standard'));
    fireEvent.click(screen.getByTestId('render-go'));
    await waitFor(() => expect(w.sent).toBeTruthy());
    expect(bad.disposed).toBe(1);
    expect(screen.getByTestId('render-gpu-fallback').textContent).toMatch(/rendered on the processor instead/);
    expect([...(screen.getByTestId('render-quality') as HTMLSelectElement).options].map((o) => o.value)).toEqual(['preview', 'realtime', 'draft', 'standard', 'high']);
    w.reply({ ok: true, png: new Uint8Array([137, 80, 78, 71]), renderMs: 10, memoryMb: 50 });
    await waitFor(() => expect(screen.getByTestId('render-img')).toBeTruthy());
  });

  it('Cancel stops the GPU render; another render at the same size reuses the GPU renderer and a new size makes a new one', async () => {
    const first = fakeGpu();
    let current = first, made = 0;
    render(<RenderDialog input={input} onSave={vi.fn()} onClose={vi.fn()} spawn={() => fakeWorker()} gpuSupported={async () => true} createGpu={async () => { made++; return current; }} isCached={async () => true} />);
    await waitFor(() => expect(screen.queryByTestId('render-realtime')).toBeNull());
    first.hold = true;
    fireEvent.click(screen.getByTestId('render-go'));
    await waitFor(() => expect(screen.getByTestId('render-progress')).toBeTruthy());
    fireEvent.click(screen.getByTestId('render-cancel'));
    expect(first.cancelled).toBe(1);
    expect(screen.queryByTestId('render-progress')).toBeNull();
    first.hold = false;
    fireEvent.click(screen.getByTestId('render-go'));
    await waitFor(() => expect(screen.getByTestId('render-img')).toBeTruthy());
    expect(made).toBe(1);   // the same renderer at the same size
    fireEvent.click(screen.getByTestId('render-again'));
    fireEvent.change(screen.getByTestId('render-size'), { target: { value: '1024' } });
    const second = fakeGpu(); current = second;
    fireEvent.click(screen.getByTestId('render-go'));
    await waitFor(() => expect(screen.getByTestId('render-img')).toBeTruthy());
    expect(made).toBe(2);
    expect(first.disposed).toBe(1);   // the old renderer was freed for the new size
    expect(second.started).toEqual([1024, 768]);
  });
});
