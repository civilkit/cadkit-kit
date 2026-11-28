// @vitest-environment node
// The TechSquid Hex nuts plugin (a third-party release zip) converted by the app and run through the interpreter on our kernel.
// Run:  CK_WASM=<kernel wasm> CK_NUTS_ZIP=<release.zip> vitest-queue run packages/plugin-wasm/src/extrusions.kernel.test.ts
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { filesFromZip, inspectPackage, type InstalledPlugin } from '@kit/plugin';
import { AgentSession } from '../../agent-tools/src';
import { placeholderSnapshot } from '../../agent-tools/src/testing/placeholder-snapshot';
import { listBodies } from '../../agent-tools/src/bodies';
import { runPlugin, type Loaded } from './host';
import { convertRelease } from './convert';
import { Interpreter, type Scratch } from './interpreter';
import { dataUrlLoader } from './package';

const ZIP = process.env.CK_NUTS_ZIP;
const on = !!(process.env.CK_WASM && ZIP && existsSync(ZIP));
let plugin: Loaded, allowed = new Set<string>(), scratch: AgentSession;
beforeAll(async () => {
  if (!on) return;
  const files = await filesFromZip(new Uint8Array(readFileSync(ZIP!)));
  if (!(files instanceof Map)) throw new Error(files.error);
  const c = await convertRelease(files);
  if ('error' in c) throw new Error(c.error);
  const i = await inspectPackage(c.files);
  if (!i.ok || !i.manifest?.wasm) throw new Error(`not installable: ${i.errors.join('; ')}`);
  allowed = new Set(i.manifest.wasm.commands);
  const rec = { id: i.manifest.id, version: i.manifest.version, manifest: i.manifest, files: i.files!, scripts: {}, binaries: i.binaries, hash: i.hash!, source: { kind: 'zip', name: 'test' }, installedAt: 0, enabled: true } as InstalledPlugin;
  plugin = await dataUrlLoader.load(rec);
  scratch = await AgentSession.open({ wasmPath: process.env.CK_WASM, snapshotFn: placeholderSnapshot as never });
}, 180_000);
afterAll(async () => { await scratch?.close(); });
const scr: Scratch = { async build(script) { const r = await scratch.runScript(script, 'new'); if (!r.ok) throw new Error(`kernel refused: ${r.errors[0]?.message}`); return listBodies(scratch); } };

const make = async (entry: string, params: object, pre: Array<[string, object]> = []) => {
  const I = new Interpreter(scr);
  for (const [c, a] of pre) await I.run(c, a);
  const log: string[] = [];
  const out = await runPlugin(plugin, entry, params, async (c, a) => { log.push(c); return I.run(c, a); }, { allow: allowed }) as { result: Record<string, unknown> };
  const rep = await scratch.runScript(I.script({ part: 'X' }), 'new');
  return { I, log, out, rep, rows: await listBodies(scratch) };
};
const dims = (b: { bbox: { min: number[]; max: number[] } | null }) => [0, 1, 2].map((i) => b.bbox!.max[i] - b.bbox!.min[i]).sort((x, y) => x - y);

describe.skipIf(!on)('Hex nuts plugin end to end', () => {
  it('make-nut: the default M3 nut builds with no unsupported command', async () => {
    const r = await make('make-nut', {});
    expect(r.rep.errors).toEqual([]);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].name).toBe('Nut M3');
  }, 180_000);
  it('make-nut: the M6 hex nut is 10 mm across the flats and 5.2 mm thick', async () => {
    const r = await make('make-nut', { size: 'M6' });
    expect(r.rep.errors).toEqual([]);
    const [thick, flats, corners] = dims(r.rows[0]);
    expect(thick).toBeCloseTo(5.2, 2);
    expect(flats).toBeCloseTo(10, 2);
    expect(corners).toBeCloseTo(10 / Math.cos(Math.PI / 6), 2);
    expect(r.rows[0].volume!).toBeGreaterThan(200);
    expect(r.rows[0].volume!).toBeLessThan((Math.sqrt(3) / 2) * 100 * 5.2);   // less than the plain hexagon: it has the bore (and a thread)
  }, 180_000);
  it('make-nut: M5, the lock nut and a nut with a pocket also build', async () => {
    for (const p of [{ size: 'M5' }, { size: 'M6', style: 'Nylon-insert lock nut' }, { size: 'M3', thread_modeled: false }]) {
      const r = await make('make-nut', p);
      expect(r.rep.errors, JSON.stringify(p)).toEqual([]);
      expect(r.rows.length, JSON.stringify(p)).toBeGreaterThan(0);
    }
  }, 300_000);
});
