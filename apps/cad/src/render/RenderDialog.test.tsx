import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { downloadNote, RenderDialog } from './RenderDialog';
import type { RenderReply, RenderRequest, RenderWorker } from './renderClient';
import '../i18n';

afterEach(cleanup);
beforeEach(() => { URL.createObjectURL = vi.fn(() => 'blob:render'); URL.revokeObjectURL = vi.fn(); });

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
});
