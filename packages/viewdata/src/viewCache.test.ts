import { describe, expect, it } from 'vitest';
import {
  canonicalJson, createBuildId, createViewCache, decodeSnapshot, checkEmbedded, embedSnapshot, embeddedSnapshot, encodeSnapshot, findSnapshot, findView, keepSnapshot, shouldEmbed, readEmbedMode, toggledEmbedMode, embedModeAfterSaveAs, capEmbedded, sayTooBigOnce, EMBED_AUTO_MS, EMBED_MAX_BYTES, takeEmbedded, memoryViewBackend, pruneViews, recipeKey,
  type ViewData, type ViewSnapshot,
} from './viewCache';

/** Two triangles that share an edge, one face each; the shared vertices have the same normal so they weld. */
function mesh() {
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]);
  const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
  return { positions, normals, triFace: new Int32Array([0, 1]), faceIds: ['F1.top', 'F1.top2'] };
}
const data = (): ViewData => ({
  body: { mesh: mesh(), edges: [{ key: 'e1', pts: [[0, 0, 0], [1, 0, 0]] }], box: { min: [0, 0, 0], max: [1, 1, 0] }, sketches: [], curves: [], planes: [], markers: [],
    surfaces: [{ id: 'S1', mesh: mesh(), edges: [], box: null }] },
  status: [{ id: 'F1', ok: true }, { id: 'F2', ok: false, code: 'nothingToCut', hint: 'x' }],
  extras: { threads: [], warnings: [] }, errors: [['F2', { code: 'nothingToCut' }]], diag: { roots: [], consequences: [], blockedBy: {}, all: [] }, limits: [['F1', 3.5]], components: [],
});
const snap = (key = 'k', build = 'b'): ViewSnapshot => ({ key, build, savedAt: 7, data: data() });
const doc = (extra: Record<string, unknown> = {}) => ({ format: 'ck-part', name: 'P', features: [{ id: 'F1', type: 'sketch', w: 1 }], seq: 2, ...extra });

describe('recipe key', () => {
  it('does not depend on key order, undefined fields, the picture or the fonts', async () => {
    const a = await recipeKey({ name: 'P', features: [{ id: 'F1', a: 1, b: 2 }], x: undefined });
    const b = await recipeKey({ features: [{ b: 2, a: 1, id: 'F1' }], name: 'P', thumbnail: 'data:...', fonts: [{ name: 'f' }] });
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });
  it('changes with any recipe change, including one number and the part name', async () => {
    const base = await recipeKey(doc());
    expect(await recipeKey(doc({ features: [{ id: 'F1', type: 'sketch', w: 1.0000001 }] }))).not.toBe(base);
    expect(await recipeKey(doc({ name: 'Q' }))).not.toBe(base);
    expect(await recipeKey(doc({ variables: { a: '1' } }))).not.toBe(base);
  });
  it('agrees with what a JSON round trip of the file gives', async () => {
    const d = { name: 'P', n: -0, big: 1e21, f: [0.1, 1 / 3], nan: Number.NaN, u: [undefined] };
    expect(await recipeKey(d)).toBe(await recipeKey(JSON.parse(JSON.stringify(d))));
    expect(canonicalJson({ b: 1, a: [1, { d: 1, c: 2 }] })).toBe('{"a":[1,{"c":2,"d":1}],"b":1}');
  });
});

/** Encode as a platform without CompressionStream would. */
async function encodePlain(s: ViewSnapshot): Promise<Uint8Array> {
  const g = globalThis as { CompressionStream?: unknown };
  const saved = g.CompressionStream;
  delete g.CompressionStream;
  try { return await encodeSnapshot(s); } finally { g.CompressionStream = saved; }
}

describe('codec', () => {
  it('round trips the view bit for bit, welded and compressed', async () => {
    const bytes = await encodeSnapshot(snap());
    const back = (await decodeSnapshot(bytes))!;
    expect(back.key).toBe('k'); expect(back.build).toBe('b'); expect(back.savedAt).toBe(7);
    const want = data(), got = back.data as ViewData;
    const m = (got.body as { mesh: ReturnType<typeof mesh> }).mesh;
    expect(m.positions).toBeInstanceOf(Float32Array);
    expect([...m.positions]).toEqual([...(want.body as { mesh: ReturnType<typeof mesh> }).mesh.positions]);
    expect([...m.normals]).toEqual([...(want.body as { mesh: ReturnType<typeof mesh> }).mesh.normals]);
    expect(m.triFace).toBeInstanceOf(Int32Array); expect([...m.triFace]).toEqual([0, 1]);
    expect(m.faceIds).toEqual(['F1.top', 'F1.top2']);
    expect(got.status).toEqual(want.status); expect(got.limits).toEqual([['F1', 3.5]]);
    expect((got.body as { surfaces: Array<{ mesh: unknown }> }).surfaces[0].mesh).toMatchObject({ faceIds: ['F1.top', 'F1.top2'] });
  });
  it('welds shared vertices (4 of 6 here) and stays small', async () => {
    const big = mesh();
    const n = 3000, pos = new Float32Array(n * 9), nrm = new Float32Array(n * 9), tf = new Int32Array(n);
    for (let i = 0; i < n / 2; i++) { pos.set(big.positions.map((v, j) => v + (j % 3 === 0 ? i % 50 : 0)), i * 18); nrm.set(big.normals, i * 18); }
    const d = data(); (d.body as { mesh: unknown }).mesh = { positions: pos, normals: nrm, triFace: tf, faceIds: ['A'] };
    const raw = pos.byteLength + nrm.byteLength;
    const bytes = await encodeSnapshot({ key: 'k', build: 'b', savedAt: 1, data: d });
    expect(bytes.length).toBeLessThan(raw / 4);
    const back = (await decodeSnapshot(bytes))!.data.body as { mesh: { positions: Float32Array } };
    expect([...back.mesh.positions]).toEqual([...pos]);
  });
  it('writes a plain record where the platform has no CompressionStream, and reads it', async () => {
    const plain = await encodePlain(snap());
    expect(plain[5]).toBe(0);
    expect((await encodeSnapshot(snap()))[5]).toBe(1);
    expect((await decodeSnapshot(plain))?.key).toBe('k');
  });
  it('returns null, never throws, for corrupt input', async () => {
    const good = await encodeSnapshot(snap());
    const cases: Uint8Array[] = [
      new Uint8Array(), new Uint8Array(20), good.subarray(0, 7), good.subarray(0, good.length >> 1), good.subarray(0, good.length - 3),
      Uint8Array.from(good, (v, i) => (i === 0 ? v ^ 1 : v)),                  // bad magic
      Uint8Array.from(good, (v, i) => (i === 4 ? 99 : v)),                       // unknown version
      Uint8Array.from(good, (v, i) => (i === 5 ? 0 : v)),                        // flagged plain but gzip inside
      Uint8Array.from(good, (v, i) => (i > 20 && i % 7 === 0 ? v ^ 0x55 : v)),  // damage inside the compressed stream
    ];
    for (const c of cases) expect(await decodeSnapshot(c)).toBeNull();
  });
  it('rejects a mesh whose indices or face numbers point outside', async () => {
    const mk = async (patch: (d: ViewData) => void) => {
      const d = data(); patch(d);
      return decodeSnapshot(await encodeSnapshot({ key: 'k', build: 'b', savedAt: 1, data: d }));
    };
    expect(await mk((d) => { (d.body as { mesh: { triFace: Int32Array } }).mesh.triFace = new Int32Array([0, 5]); })).toBeNull();
    expect(await mk(() => {})).not.toBeNull();
    // a plain record cut short: a section runs past the end
    const plain = await encodePlain(snap());
    expect(await decodeSnapshot(plain.subarray(0, plain.length - 8))).toBeNull();
  });
});

describe('cache', () => {
  it('returns the snapshot only for the same recipe key and kernel build', async () => {
    const be = memoryViewBackend(); const c = createViewCache(be, { now: () => 5 });
    await c.save('K1', 'B1', data());
    expect((await c.lookup('K1', 'B1'))?.savedAt).toBe(5);
    expect(await c.lookup('K1', 'B2')).toBeNull();      // another kernel
    expect(await c.lookup('K2', 'B1')).toBeNull();      // another recipe
  });
  it('a record stored under one key but holding another is not trusted, and is dropped', async () => {
    const be = memoryViewBackend(); const c = createViewCache(be);
    be.items.set('K1', { key: 'K1', build: 'B1', savedAt: 1, bytes: await encodeSnapshot(snap('OTHER', 'B1')) });
    expect(await c.lookup('K1', 'B1')).toBeNull();
    expect(be.items.has('K1')).toBe(false);
  });
  it('a corrupt record is ignored and removed; a failing backend is a miss', async () => {
    const be = memoryViewBackend(); const c = createViewCache(be);
    be.items.set('K', { key: 'K', build: 'B', savedAt: 1, bytes: new Uint8Array([1, 2, 3]) });
    expect(await c.lookup('K', 'B')).toBeNull();
    expect(be.items.size).toBe(0);
    const broken = createViewCache({ get: () => Promise.reject(new Error('x')), put: () => Promise.reject(new Error('x')), all: () => Promise.reject(new Error('x')), remove: () => Promise.reject(new Error('x')) });
    expect(await broken.lookup('K', 'B')).toBeNull();
    await expect(broken.save('K', 'B', data())).resolves.toBeUndefined();
    expect(await createViewCache(null).lookup('K', 'B')).toBeNull();
  });
  it('keeps the newest records and drops over-budget old ones', () => {
    const l = Array.from({ length: 12 }, (_, i) => ({ key: `k${i}`, savedAt: i, size: 10 }));
    expect(pruneViews(l, 8, 1e9).sort()).toEqual(['k0', 'k1', 'k2', 'k3']);
    expect(pruneViews([{ key: 'a', savedAt: 1, size: 100 }, { key: 'b', savedAt: 2, size: 100 }], 8, 50)).toEqual(['a']);   // the newest stays even when it alone is over
  });
  it('prunes on save', async () => {
    const be = memoryViewBackend(); let t = 0; const c = createViewCache(be, { now: () => ++t });
    for (let i = 0; i < 11; i++) await c.save(`K${i}`, 'B', data());
    expect(be.items.size).toBe(8); expect(be.items.has('K10')).toBe(true); expect(be.items.has('K0')).toBe(false);
  });
});

describe('findSnapshot / keepSnapshot', () => {
  const build = (id: string | null) => () => Promise.resolve(id);
  it('a stale snapshot is never returned: edited recipe, other kernel, no kernel id', async () => {
    const be = memoryViewBackend(); const c = createViewCache(be);
    const d = doc();
    await keepSnapshot(c, build('wasm:1'), d, data());
    expect((await findSnapshot(c, build('wasm:1'), d))?.data.status.length).toBe(2);
    expect((await findSnapshot(c, build('wasm:1'), { ...d, fonts: [], thumbnail: 'x' }))).not.toBeNull();   // the picture and fonts are not the recipe
    expect(await findSnapshot(c, build('wasm:1'), doc({ features: [{ id: 'F1', type: 'sketch', w: 2 }] }))).toBeNull();
    expect(await findSnapshot(c, build('wasm:2'), d)).toBeNull();
    expect(await findSnapshot(c, build(null), d)).toBeNull();
  });
  it('findView: the exact build first, else the same recipe from another build as provisional; never another recipe', async () => {
    const c = createViewCache(memoryViewBackend());
    const d = doc();
    await keepSnapshot(c, build('wasm:1'), d, data());
    expect(await findView(c, build('wasm:1'), d)).toMatchObject({ provisional: false });
    const p = await findView(c, build('wasm:2'), d);
    expect(p).toMatchObject({ provisional: true, snapshot: { build: 'wasm:1' } });
    expect(await findView(c, build('wasm:2'), doc({ features: [{ id: 'F1', type: 'sketch', w: 2 }] }))).toBeNull();
    expect(await findView(c, build(null), d)).toBeNull();
    // the real build's view replaces it under the new build
    await keepSnapshot(c, build('wasm:2'), d, data());
    expect(await findView(c, build('wasm:2'), d)).toMatchObject({ provisional: false });
  });
  it('nothing is stored without a kernel id or a view', async () => {
    const be = memoryViewBackend(); const c = createViewCache(be);
    await keepSnapshot(c, build(null), doc(), data());
    await keepSnapshot(c, build('b'), doc(), null);
    expect(be.items.size).toBe(0);
  });
  it('the build id is the hash of the wasm bytes, asked once; a failed fetch gives null', async () => {
    let n = 0;
    const id = createBuildId(async () => { n++; return new Uint8Array([1, 2, 3]).buffer; });
    const a = await id(); expect(await id()).toBe(a); expect(n).toBe(1);
    expect(a).toMatch(/^wasm-sha256:[0-9a-f]{64}$/);
    expect(await createBuildId(async () => { throw new Error('offline'); })()).toBeNull();
    expect(await createBuildId(async () => new Uint8Array([1, 2, 4]).buffer)()).not.toBe(a);
  });
});

describe('the view inside the file', () => {
  const build = (id: string | null) => () => Promise.resolve(id);
  it('a view written with a part is read back for exactly that recipe and kernel, and survives JSON', async () => {
    const d = doc();
    const field = JSON.parse(JSON.stringify(await embedSnapshot(build('wasm:1'), d, data())));   // as it goes through the file
    expect(field).toMatchObject({ format: 'ck-view', build: 'wasm:1' });
    const file = JSON.parse(JSON.stringify({ ...d, viewCache: field }));
    const { doc: bare, embedded } = takeEmbedded(file);
    expect('viewCache' in bare).toBe(false);
    const s = await embeddedSnapshot(build('wasm:1'), bare, embedded);
    expect(s?.data.status).toEqual(data().status);
    expect((s?.data.body as { mesh: { positions: Float32Array } }).mesh.positions).toEqual(mesh().positions);
  });
  it('is ignored when the part was edited, the kernel differs, or the field is damaged', async () => {
    const d = doc();
    const field = await embedSnapshot(build('wasm:1'), d, data());
    expect(await embeddedSnapshot(build('wasm:1'), doc({ features: [{ id: 'F1', type: 'sketch', w: 2 }] }), field)).toBeNull();
    expect(await embeddedSnapshot(build('wasm:2'), d, field)).toBeNull();
    expect(await embeddedSnapshot(build(null), d, field)).toBeNull();
    expect(await embeddedSnapshot(build('wasm:1'), d, { ...field, data: 'AAAA' })).toBeNull();
    expect(await embeddedSnapshot(build('wasm:1'), d, { ...field, data: '!!not base64' })).toBeNull();
    expect(await embeddedSnapshot(build('wasm:1'), d, 'junk')).toBeNull();
    expect(await embeddedSnapshot(build('wasm:1'), d, undefined)).toBeNull();
  });
  it('nothing is written without a kernel id or a view; a part with no field passes through', async () => {
    expect(await embedSnapshot(build(null), doc(), data())).toBeNull();
    expect(await embedSnapshot(build('b'), doc(), null)).toBeNull();
    const d = doc();
    expect(takeEmbedded(d)).toEqual({ doc: d, embedded: undefined });
  });
});

describe('why a stored view in a file is not used', () => {
  const build = (id: string | null) => () => Promise.resolve(id);
  const stored = async () => JSON.parse(JSON.stringify(await embedSnapshot(build('wasm:1'), doc(), data())));
  it('accepts the view of exactly this recipe and build', async () => {
    const r = await checkEmbedded(build('wasm:1'), doc(), await stored());
    expect(r.ok).toBe(true);
  });
  it('says recipe for an edited part', async () => {
    expect(await checkEmbedded(build('wasm:1'), doc({ features: [{ id: 'F1', type: 'sketch', w: 2 }] }), await stored())).toEqual({ ok: false, reason: 'recipe' });
  });
  it('another kernel build: the view of the same recipe is a provisional preview; an edited recipe is still refused', async () => {
    const r = await checkEmbedded(build('wasm:2'), doc(), await stored());
    expect(r.ok && r.provisional).toBe(true);
    expect(r.ok && r.snapshot.build).toBe('wasm:1');   // the snapshot keeps the build that made it
    expect(r.ok && r.snapshot.data.status).toEqual(data().status);
    expect(await checkEmbedded(build('wasm:2'), doc({ name: 'Q' }), await stored())).toEqual({ ok: false, reason: 'recipe' });
    // the exact-match helper never hands out a provisional view
    expect(await embeddedSnapshot(build('wasm:2'), doc(), await stored())).toBeNull();
  });
  it('the same build is not provisional', async () => {
    const r = await checkEmbedded(build('wasm:1'), doc(), await stored());
    expect(r).toMatchObject({ ok: true, provisional: false });
  });
  it('says version for a view format this code does not know', async () => {
    expect(await checkEmbedded(build('wasm:1'), doc(), { ...(await stored()), version: 99 })).toEqual({ ok: false, reason: 'version' });
  });
  it('says corrupt for a damaged or malformed field', async () => {
    const f = await stored();
    for (const bad of [{ ...f, data: 'AAAA' }, { ...f, data: '!!not base64' }, { ...f, key: 7 }, { ...f, format: 'other' }, 'junk', 42]) {
      expect(await checkEmbedded(build('wasm:1'), doc(), bad)).toEqual({ ok: false, reason: 'corrupt' });
    }
  });
  it('a record whose inner key or build disagrees with the field is corrupt', async () => {
    const inner = await embedSnapshot(build('wasm:9'), doc(), data());
    expect(await checkEmbedded(build('wasm:1'), doc(), { ...inner!, build: 'wasm:1' })).toEqual({ ok: false, reason: 'corrupt' });
    expect(await checkEmbedded(build('wasm:2'), doc(), { ...inner!, build: 'wasm:1' })).toEqual({ ok: false, reason: 'corrupt' });
  });
  it('a provisional view still has to decode: version and corrupt are refused for any build', async () => {
    const f = await stored();
    expect(await checkEmbedded(build('wasm:2'), doc(), { ...f, version: 99 })).toEqual({ ok: false, reason: 'version' });
    expect(await checkEmbedded(build('wasm:2'), doc(), { ...f, data: 'AAAA' })).toEqual({ ok: false, reason: 'corrupt' });
  });
  it('has no reason (so no notice) when the file carries no view, or the kernel build is unknown', async () => {
    expect(await checkEmbedded(build('wasm:1'), doc(), undefined)).toEqual({ ok: false, reason: null });
    expect(await checkEmbedded(build('wasm:1'), doc(), null)).toEqual({ ok: false, reason: null });
    expect(await checkEmbedded(build(null), doc(), await stored())).toEqual({ ok: false, reason: null });
  });
});

describe('when a save carries the view', () => {
  it('auto: a part whose build took 3 s or more, or a file that came with a view; always and never override', () => {
    expect(shouldEmbed('auto', { openedWithView: false, buildMs: null })).toBe(false);
    expect(shouldEmbed('auto', { openedWithView: false, buildMs: EMBED_AUTO_MS - 1 })).toBe(false);
    expect(shouldEmbed('auto', { openedWithView: false, buildMs: EMBED_AUTO_MS })).toBe(true);
    expect(EMBED_AUTO_MS).toBe(3000);
    expect(shouldEmbed('auto', { openedWithView: false, buildMs: 555_000 })).toBe(true);
    expect(shouldEmbed('auto', { openedWithView: true, buildMs: 10 })).toBe(true);
    expect(shouldEmbed('always', { openedWithView: false, buildMs: 0 })).toBe(true);
    expect(shouldEmbed('never', { openedWithView: true, buildMs: 555_000 })).toBe(false);   // an explicit off wins
  });
  it('the stored preference: auto by default; the old key counts only as an explicit on', () => {
    expect(readEmbedMode(null, null)).toBe('auto');
    expect(readEmbedMode(null, '1')).toBe('always');
    expect(readEmbedMode(null, '0')).toBe('auto');   // also written by every default Save As: mostly the old default, not a choice
    expect(readEmbedMode('never', '1')).toBe('never');
    expect(readEmbedMode('auto', '0')).toBe('auto');   // the new key, once written, wins over the old one
  });
  it('the stored preference is unchecked data: only the known values count', () => {
    for (const junk of ['bogus', '', 'NEVER', ' auto', 'true', '1', 0, 1, true, {}, ['auto'], undefined]) {
      expect(readEmbedMode(junk, null)).toBe('auto');
    }
    for (const junk of ['true', 'on', ' 1', '01', 'off', '', 1, 0, false, null, undefined, {}]) {
      expect(readEmbedMode(null, junk)).toBe('auto');
    }
    expect(readEmbedMode('bogus', '1')).toBe('always');   // a broken new key falls back to the old one
    expect(readEmbedMode('bogus', '0')).toBe('auto');
  });
  it('the menu toggle and the Save As box', () => {
    // a quick part (auto would not embed): on is an explicit always, and off again is back to auto
    expect(toggledEmbedMode(false, false)).toBe('always');
    expect(toggledEmbedMode(true, false)).toBe('auto');
    // a slow part (auto embeds): off is an explicit never, and on again is back to auto
    expect(toggledEmbedMode(true, true)).toBe('never');
    expect(toggledEmbedMode(false, true)).toBe('auto');
    expect(embedModeAfterSaveAs('auto', true, true)).toBe('auto');    // left as it was: the preference stays
    expect(embedModeAfterSaveAs('auto', false, false)).toBe('auto');
    expect(embedModeAfterSaveAs('auto', true, false)).toBe('never');  // unticked: explicit off
    expect(embedModeAfterSaveAs('never', false, true)).toBe('always');
  });
  it('a view over the cap is not embedded and its size is reported', () => {
    const e = { format: 'ck-view' as const, version: 1, key: 'k', build: 'b', data: 'x'.repeat(100) };
    expect(capEmbedded(e, 100)).toEqual({ view: e, tooBig: null });
    expect(capEmbedded(e, 99)).toEqual({ view: null, tooBig: 100 });
    expect(capEmbedded(null)).toEqual({ view: null, tooBig: null });
    expect(EMBED_MAX_BYTES).toBe(64 * 1024 * 1024);
  });
  it('the too-big notice is said once per document in a session, not on every save', () => {
    const said = new Set<string>();
    expect(sayTooBigOnce(said, 'Big')).toBe(true);
    expect(sayTooBigOnce(said, 'Big')).toBe(false);
    expect(sayTooBigOnce(said, 'Big')).toBe(false);
    expect(sayTooBigOnce(said, 'Other')).toBe(true);
  });
});
