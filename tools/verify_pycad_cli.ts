// CLI behind tools/verify_pycad.mjs: runs Gates 1-4 (translate, per-component & assembly regen/validate, bounds,
// swept kinematic contact check) and Gate 5 (multi-angle headless PNG snapshots via @kit/snapshot).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { snapshotOf } from '@kit/snapshot';
import { formatVerifyReport, verifyPyCadModel } from '../packages/pycad/src/verify';

const USAGE = `usage: node tools/verify_pycad.mjs <model.py> [options]
  --shots DIR              render multi-angle PNG snapshots (orthos, iso_front, iso_back) to DIR
  --closeup x,y,z,r:NAME   also render a zoomed close-up PNG centered at (x,y,z) with radius r (repeatable)
  --size N                 panel size in px for snapshots (default 900)
  --frames N               sampled frames per Motion study (default 9)
  --primary-only           only sweep the primary ("Move all joints") study
  --no-contact             disable inter-part collision checking during Motion sweeps
  --clearance MM           minimum clearance in mm for contact checking (default 0)
  --allow-skipped          do not fail Gate 1 when Sand3D lines are skipped
  --json FILE              write full JSON verification report to FILE
  --emit-ckpart FILE       write the generated .ckpart document to FILE
  --wasm FILE              kernel wasm (default CK_WASM or apps/cad/public/kernel/ck_wasm.wasm)`;

const args = process.argv.slice(2);
if (!args.length || args.includes('--help')) { console.log(USAGE); process.exit(args.length ? 0 : 1); }

const input = args.shift()!;
const flags = new Set<string>();
const opts: Record<string, string[]> = {};
while (args.length) {
  const k = args.shift()!;
  if (!k.startsWith('--')) { console.error(`unexpected argument: ${k}`); process.exit(1); }
  const key = k.slice(2);
  if (key === 'primary-only' || key === 'no-contact' || key === 'allow-skipped') flags.add(key);
  else (opts[key] ??= []).push(args.shift() ?? '');
}
const one = (k: string) => opts[k]?.[0];
const wasmPath = one('wasm') ?? process.env.CK_WASM ?? resolve(process.cwd(), 'apps/cad/public/kernel/ck_wasm.wasm');
const src = readFileSync(input, 'utf8');

const { report, built } = await verifyPyCadModel(src, {
  fileName: basename(input),
  wasmPath,
  allowSkipped: flags.has('allow-skipped'),
  studySamples: one('frames') ? Number(one('frames')) : 9,
  checkContact: !flags.has('no-contact'),
  clearance: one('clearance') ? Number(one('clearance')) : 0,
  primaryStudyOnly: flags.has('primary-only'),
});

console.log(formatVerifyReport(report));

if (one('emit-ckpart')) {
  writeFileSync(one('emit-ckpart')!, JSON.stringify(built.part, null, 2));
  console.log(`\nWrote .ckpart -> ${one('emit-ckpart')}`);
}
if (one('json')) {
  writeFileSync(one('json')!, JSON.stringify(report, null, 2));
  console.log(`Wrote JSON report -> ${one('json')}`);
}

const shotsDir = one('shots');
if (shotsDir) {
  mkdirSync(shotsDir, { recursive: true });
  const size = one('size') ? Number(one('size')) : 900;
  const session = await Session.open(built.part as unknown as PartDoc, { wasmPath });
  try {
    const views: Array<{ file: string; opts: Parameters<typeof snapshotOf>[1] }> = [
      { file: 'orthos.png', opts: { sheet: 'orthos', up: 'z', size: Math.round(size * 0.7), style: 'edges' } },
      { file: 'iso_front.png', opts: { view: { azimuth: 38, elevation: 24 }, up: 'z', size, style: 'edges' } },
      { file: 'iso_back.png', opts: { view: { azimuth: -142, elevation: 22 }, up: 'z', size, style: 'edges' } },
    ];
    for (const cu of opts.closeup ?? []) {
      const [coords, label] = cu.split(':');
      const [x, y, z, r] = coords.split(',').map(Number);
      const safe = (label || 'closeup').replace(/[^A-Za-z0-9_-]/g, '_');
      views.push({
        file: `closeup_${safe}.png`,
        opts: { view: { azimuth: 35, elevation: 18 }, up: 'z', size, style: 'edges', frame: { center: [x, y, z], radius: r } },
      });
    }
    console.log(`\nGate 5 (Visual Snapshots -> ${shotsDir}):`);
    for (const v of views) {
      const r = await snapshotOf(session, v.opts);
      const out = join(shotsDir, v.file);
      writeFileSync(out, r.png);
      console.log(`  - ${out} (${r.width}x${r.height}, ${r.meta.triangles} tris, ${r.meta.ms} ms)`);
    }
  } finally {
    await session.close();
  }
}

process.exit(report.ok ? 0 : 1);
