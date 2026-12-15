// Encode RGBA pixels (an ImageData frame from the preview) as PNG without freezing the page: a small worker with an OffscreenCanvas
// does the compression off the main thread. Falls back to an OffscreenCanvas here, then to the window's canvas encoder.

let worker: Worker | null = null;
let workerUrl = '';
let seq = 0;
const waiting = new Map<number, { resolve: (b: Uint8Array) => void; reject: (e: unknown) => void }>();

const WORKER_SRC = `
self.onmessage = async (e) => {
  const { id, width, height, buffer } = e.data;
  try {
    const c = new OffscreenCanvas(width, height);
    const x = c.getContext('2d');
    if (!x) throw new Error('no 2d context');
    x.putImageData(new ImageData(new Uint8ClampedArray(buffer), width, height), 0, 0);
    const blob = await c.convertToBlob({ type: 'image/png' });
    const buf = await blob.arrayBuffer();
    self.postMessage({ id, buf }, [buf]);
  } catch (err) {
    self.postMessage({ id, err: String(err) });
  }
};
`;

function stopWorker(): void {
  try { worker?.terminate(); } catch { /* gone */ }
  worker = null;
  if (workerUrl) { URL.revokeObjectURL(workerUrl); workerUrl = ''; }
}

function ensureWorker(): Worker | null {
  if (worker) return worker;
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof URL.createObjectURL !== 'function') return null;
  try {
    workerUrl = URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' }));
    worker = new Worker(workerUrl);
    worker.onmessage = (e: MessageEvent<{ id: number; buf?: ArrayBuffer; err?: string }>) => {
      const w = waiting.get(e.data.id);
      if (!w) return;
      waiting.delete(e.data.id);
      if (e.data.buf) w.resolve(new Uint8Array(e.data.buf));
      else w.reject(new Error(e.data.err || 'PNG encode failed'));
    };
    worker.onerror = (e) => {
      for (const w of waiting.values()) w.reject(new Error(e.message || 'PNG worker error'));
      waiting.clear();
      stopWorker();
    };
    return worker;
  } catch {
    stopWorker();
    return null;
  }
}

async function encodeInWorker(frame: ImageData): Promise<Uint8Array> {
  const w = ensureWorker();
  if (!w) throw new Error('no worker');
  const id = ++seq;
  // the worker takes ownership of its copy of the pixels (the preview may draw the next frame meanwhile)
  const copy = new Uint8ClampedArray(frame.data);
  return new Promise<Uint8Array>((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    try { w.postMessage({ id, width: frame.width, height: frame.height, buffer: copy.buffer }, [copy.buffer]); }
    catch (e) { waiting.delete(id); reject(e); }
  });
}

/** PNG bytes of an RGBA frame. Never blocks the main thread where a worker is available. */
export async function encodePng(frame: ImageData): Promise<Uint8Array> {
  try { return await encodeInWorker(frame); } catch { /* fall through to encoding here */ }
  const { width, height } = frame;
  if (typeof OffscreenCanvas !== 'undefined') {
    const c = new OffscreenCanvas(width, height);
    const x = c.getContext('2d');
    if (x) {
      x.putImageData(new ImageData(new Uint8ClampedArray(frame.data), width, height), 0, 0);
      const blob = await c.convertToBlob({ type: 'image/png' });
      return new Uint8Array(await blob.arrayBuffer());
    }
  }
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  const x = c.getContext('2d');
  if (!x) throw new Error('no canvas to encode the PNG');
  x.putImageData(new ImageData(new Uint8ClampedArray(frame.data), width, height), 0, 0);
  const blob = await new Promise<Blob | null>((res) => c.toBlob((b) => res(b), 'image/png'));
  if (!blob) throw new Error('PNG encode failed');
  return new Uint8Array(await blob.arrayBuffer());
}
