// Drive the vendored Jolteon wasm (render/jolteon/jolteon.wasm): load a GLB under an alias, evaluate a scene script, export a PNG.
// The module has no imports and a C-style interface (jolteon_alloc, jolteon_session_*, jolteon_result_*). It is single threaded, so a
// render blocks the thread it runs on: in the app that is a worker (render.worker.ts); the tests call it directly in Node.

interface JolteonExports {
  memory: WebAssembly.Memory;
  jolteon_alloc(len: number): number;
  jolteon_session_new(): number;
  jolteon_session_free(id: number): void;
  jolteon_session_load(id: number, aliasPtr: number, aliasLen: number, extPtr: number, extLen: number, dataPtr: number, dataLen: number): void;
  jolteon_session_eval(id: number, srcPtr: number, srcLen: number, flags: number): void;
  jolteon_session_export(id: number, fmtPtr: number, fmtLen: number): void;
  jolteon_result_ptr(): number;
  jolteon_result_len(): number;
  jolteon_result_is_err(): number;
}

export interface JolteonResult {
  png: Uint8Array;
  /** Jolteon's report of the render (camera, exposure, objects) */
  log: string;
  loadMs: number;
  renderMs: number;
  /** size of the wasm memory at the end, in MB */
  memoryMb: number;
}

/** Render `script` with the GLB loaded as `alias`. Throws with Jolteon's message when the load, the script or the export fails. */
export async function runJolteon(wasm: WebAssembly.Module | BufferSource, glb: Uint8Array, alias: string, script: string): Promise<JolteonResult> {
  const mod = wasm instanceof WebAssembly.Module ? wasm : await WebAssembly.compile(wasm);
  const inst = await WebAssembly.instantiate(mod, {});
  const x = inst.exports as unknown as JolteonExports;
  const enc = new TextEncoder();
  const put = (bytes: Uint8Array): [number, number] => {
    const p = x.jolteon_alloc(bytes.length);
    new Uint8Array(x.memory.buffer, p, bytes.length).set(bytes);   // the buffer is read after alloc: alloc may grow the memory
    return [p, bytes.length];
  };
  const result = (): Uint8Array => new Uint8Array(x.memory.buffer, x.jolteon_result_ptr(), x.jolteon_result_len()).slice();
  const check = (what: string): string => {
    const text = new TextDecoder().decode(result());
    if (x.jolteon_result_is_err()) throw new Error(`Jolteon ${what}: ${text.split('\n')[0]}`);
    return text;
  };
  const id = x.jolteon_session_new();
  try {
    const t0 = performance.now();
    const [ap, al] = put(enc.encode(alias)), [ep, el] = put(enc.encode('glb')), [dp, dl] = put(glb);
    x.jolteon_session_load(id, ap, al, ep, el, dp, dl);
    check('load');
    const t1 = performance.now();
    const [sp, sl] = put(enc.encode(script));
    x.jolteon_session_eval(id, sp, sl, 0);
    const log = check('render');
    const t2 = performance.now();
    const [fp, fl] = put(enc.encode('png'));
    x.jolteon_session_export(id, fp, fl);
    if (x.jolteon_result_is_err()) check('export');
    const png = result();
    return { png, log, loadMs: Math.round(t1 - t0), renderMs: Math.round(t2 - t1), memoryMb: Math.round(x.memory.buffer.byteLength / 1048576) };
  } finally {
    x.jolteon_session_free(id);
  }
}
