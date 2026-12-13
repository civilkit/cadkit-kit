// The files that ship with the app (samples, benchmark parts) were made by earlier builds. Saving each one writes its sketches again exactly as stored
// (no constraint, entity, point or extra field dropped or rewritten), and every constraint kind in them is one the solver knows.
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { FileManager } from './files/fileManager';
import { isPartFormat } from './partVersion';

const KNOWN = new Set(['horizontal', 'vertical', 'coincident', 'parallel', 'perpendicular', 'tangent', 'equal', 'collinear', 'symmetric', 'midpoint', 'fix', 'pointOnLine', 'pointOnCircle', 'onCurve', 'concentric',
  'distance', 'hdist', 'vdist', 'pldist', 'radius', 'diameter', 'angle', 'arclength', 'raddiff', 'smooth', 'curvature', 'symmetricAxis', 'lockAngle', 'lockLength']);
const dirs = [join(process.cwd(), 'apps/cad/public/samples'), join(process.cwd(), 'docs/bench-solidcraft')];
const files = dirs.flatMap((d) => { try { return readdirSync(d).filter((n) => n.endsWith('.ckpart')).map((n) => join(d, n)); } catch { return []; } }).filter((f) => statSync(f).size < 3_000_000);
const sketchesOf = (d: { features?: unknown[] }) => (d.features ?? []).filter((f) => (f as { type?: string }).type === 'sketch');

describe('shipped parts keep their sketches through Save', () => {
  it('every sketch of every sample and benchmark part is written as stored, and its constraint kinds are known', async () => {
    let withSketches = 0;
    const kinds = new Map<string, number>();
    const bad: string[] = [];
    for (const f of files) {
      const raw = JSON.parse(readFileSync(f, 'utf8')) as { format?: string; features?: unknown[]; name: string };
      if (!isPartFormat(raw.format) || !sketchesOf(raw).length) continue;
      withSketches++;
      for (const s of sketchesOf(raw) as Array<{ constraints?: Array<{ type: string }> }>) for (const k of s.constraints ?? []) kinds.set(k.type, (kinds.get(k.type) ?? 0) + 1);
      let text = '';
      const fm = new FileManager({ saveFile: async (_n, data) => { text = String(data); }, canOverwrite: () => false }, null);
      await fm.save(structuredClone(raw), { saveAs: true, fileName: 'x.ckpart' });
      if (JSON.stringify(sketchesOf(JSON.parse(text))) !== JSON.stringify(sketchesOf(raw))) bad.push(f.split('/').pop()!);
    }
    expect(bad).toEqual([]);
    expect(withSketches).toBeGreaterThan(20);
    expect([...kinds.keys()].filter((k) => !KNOWN.has(k))).toEqual([]);
  }, 120000);
});
