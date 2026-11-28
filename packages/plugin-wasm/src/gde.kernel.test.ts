// @vitest-environment node
// The Gen design engine plugin (a third-party release zip): apply-material, optimise-plate and bar-bracket (they start with document.inspect and read its `bodies` list) converted by the app and run through the interpreter on our kernel.
// Run:  CK_WASM=<kernel wasm> CK_GDE_ZIP=<release.zip> vitest-queue run packages/plugin-wasm/src/extrusions.kernel.test.ts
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

const ZIP = process.env.CK_GDE_ZIP;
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
const BAR: Array<[string, object]> = [['solid.box', { name: 'Bar', corner: [0, 0, 0], length: 50, width: 10, height: 10 }]];

describe.skipIf(!on)('Gen design engine end to end', () => {
  it('apply-material and optimise-plate no longer stop on the body list', async () => {
    const a = await make('apply-material', { material: 'steel-s235jr', body: 'Bar' }, BAR);
    expect(a.rep.errors).toEqual([]);
    const o = await make('optimise-plate', { width_mm: 120, height_mm: 60, thickness_mm: 8, cells: 20, iterations: 10 });
    expect(o.rep.errors).toEqual([]);
    expect(o.rows.length).toBeGreaterThan(0);
  }, 300_000);
  it('bar-bracket builds', async () => {
    const r = await make('bar-bracket', {});
    expect(r.rep.errors).toEqual([]);
  }, 300_000);
});
