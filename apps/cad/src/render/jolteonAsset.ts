// Where the Jolteon wasm is served from, and whether this browser already has it. The site's service worker does not store it at install
// (tools/pages/sw.mjs ON_DEMAND, it is ~1 MB and few visits render); the first render downloads it and the service worker keeps it.
import url from './jolteon/jolteon.wasm?url';

export const JOLTEON_WASM_URL: string = url;
/** Rounded size of the download, for the dialog (the wasm is 1,068,257 bytes). */
export const JOLTEON_WASM_MB = 1;

const KEY = 'ck.render.jolteonFetched';

/** True when a render can start without downloading the renderer: it is in the service worker's cache, or (no service worker, e.g. a local
 *  build) an earlier render in this browser fetched this exact file. Any doubt (no storage, an error) counts as not downloaded yet. */
export async function jolteonCached(wasmUrl = JOLTEON_WASM_URL): Promise<boolean> {
  try {
    const sw = typeof navigator !== 'undefined' && navigator.serviceWorker?.controller;
    if (sw && typeof caches !== 'undefined') return !!(await caches.match(new URL(wasmUrl, location.href).href));
    return localStorage.getItem(KEY) === wasmUrl;
  } catch { return false; }
}

/** Called after a render finished: the file is now in the browser (service worker cache or HTTP cache). */
export function markJolteonFetched(wasmUrl = JOLTEON_WASM_URL): void {
  try { localStorage.setItem(KEY, wasmUrl); } catch { /* private mode: the note shows again, harmless */ }
}
