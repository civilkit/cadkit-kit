import type { Platform } from './index';
import { idbHandleStore, readHandleWith, saveDocumentWith, type FsEnv } from './fsaccess';
import { bytesText } from './gzip';
import { isBinaryName } from './kinds';
import { detectDesktopSlicers, sendToSlicerWith } from './slicer';

const MIME: Record<string, string> = { stl: 'model/stl', obj: 'model/obj', '3mf': 'model/3mf', dxf: 'image/vnd.dxf', svg: 'image/svg+xml', step: 'model/step', stp: 'model/step', ckpart: 'application/json', json: 'application/json', gz: 'application/gzip' };
const mimeFor = (name: string) => MIME[name.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';

type PickedFile = { name: string; text: string; bytes?: Uint8Array };

function pick(accept: string[] | undefined, multiple: boolean): Promise<PickedFile[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = multiple;
    // both cases of each extension: some pickers match the accept list case-sensitively
    if (accept?.length) input.accept = [...new Set(accept.flatMap((e) => [e.toLowerCase(), e.toUpperCase().replace(/^\./, '.')]))].join(',');
    input.onchange = async () => {
      const out: PickedFile[] = [];
      for (const f of Array.from(input.files ?? [])) {
        // bytes always (a binary container read as text is garbage, an STL arrives empty); text only for the text kinds
        const bytes = new Uint8Array(await f.arrayBuffer());
        out.push({ name: f.name, text: isBinaryName(f.name) ? '' : await bytesText(bytes), bytes });
      }
      resolve(out);
    };
    // Cancel has no change event; a later focus with no selection means cancel.
    input.oncancel = () => resolve([]);
    input.click();
  });
}

export function createWebPlatform(opts: { base?: string } = {}): Platform {
  const base = opts.base ?? '/';
  return {
    openFile(opts?: { accept?: string[] }): Promise<PickedFile | null> {
      return pick(opts?.accept, false).then((l) => l[0] ?? null);
    },
    openFiles(opts?: { accept?: string[] }): Promise<PickedFile[]> {
      return pick(opts?.accept, true);
    },
    saveFile(name: string, data: string | Uint8Array, mime?: string): Promise<void> {
      const blob = new Blob([data as BlobPart], { type: mime ?? mimeFor(name) });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
      return Promise.resolve();
    },
    async listSamples(): Promise<Array<{ id: string; title: string; url: string; detail?: string; category?: string; tags?: string[] }>> {
      try {
        const r = await fetch(`${base}samples/index.json`);
        if (!r.ok) return [];
        const entries = (await r.json()) as Array<{ id: string; title: string; file: string; detail?: string; category?: string; tags?: string[] }>;
        return entries.map((e) => ({ id: e.id, title: e.title, detail: e.detail, category: e.category, tags: e.tags, url: `${base}samples/${e.file}` }));
      } catch {
        return [];
      }
    },
    canOverwrite: () => typeof (globalThis as { showSaveFilePicker?: unknown }).showSaveFilePicker === 'function',
    saveDocument(name, data, opts) {
      const env: FsEnv = {
        showSaveFilePicker: (globalThis as { showSaveFilePicker?: FsEnv['showSaveFilePicker'] }).showSaveFilePicker?.bind(globalThis),
        download: (n, d) => this.saveFile(n, d),
      };
      return saveDocumentWith(env, name, data, opts);
    },
    readHandle: readHandleWith,
    handleStore: () => { try { return idbHandleStore(globalThis.indexedDB); } catch { return null; } },
    detectSlicers: detectDesktopSlicers,
    openInSlicer(slicerId, bytes, filename) {
      return sendToSlicerWith(slicerId, bytes, filename, (n, d, m) => this.saveFile(n, d, m));
    },
    wasmUrl(): string {
      const path = `${base}kernel/ck_wasm.wasm`;
      // The kernel worker fetches this from its own script URL (assets/...), so a relative base (a static site that may sit
      // under any sub-path) must be made absolute against the page first.
      if (/^(\/|[a-z][a-z0-9+.-]*:)/i.test(path)) return path;
      const doc = (globalThis as { document?: { baseURI?: string } }).document;
      return doc?.baseURI ? new URL(path, doc.baseURI).href : path;
    },
  };
}
