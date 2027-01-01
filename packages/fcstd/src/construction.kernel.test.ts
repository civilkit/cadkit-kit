// Helper geometry whose only mark is in the flags: a hexagon and the circle it was drawn on. Read right, the block is the hexagon; read
// wrong, the check against the stored shape must say so. The document is made here, from the padded rectangle of the corpus.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorkerKernel, type WorkerKernel } from '@ck/kernel-client/node';

import { zip } from './fixture';
import { openFcstd } from './result';
import type { FcKernel } from './stored';
import { zipEntries, zipFile } from './zip';

const FILE = process.cwd() + '/packages/fcstd/corpus/generated/10_sketch_rect_pad.FCStd';
const circle = (flags: string, mark = '') => `<Geometry type="Part::GeomCircle" id="99"><GeoExtensions count="1"><GeoExtension type="Sketcher::SketchGeometryExtension" id="99" internalGeometryType="0" geometryModeFlags="${flags}" geometryLayer="0"/></GeoExtensions><Circle CenterX="3" CenterY="2" CenterZ="0" NormalX="0" NormalY="0" NormalZ="1" AngleXU="0" Radius="60"/>${mark}</Geometry>`;
const HELPER = '00000000000000000000000000000010', REAL = '00000000000000000000000000000000';

/** The padded rectangle with a circle added; `lines` and `ring` are the flags of the rectangle and of the circle, with no other mark. */
async function made(lines: string, ring: string) {
  const bytes = new Uint8Array(readFileSync(FILE)), files: Record<string, string> = {};
  for (const e of zipEntries(bytes)) files[e.name] = new TextDecoder().decode((await zipFile(bytes, e.name))!);
  files['Document.xml'] = files['Document.xml'].replace(/(<Property name="Geometry"[^>]*>\s*<GeometryList count=")4(">)([\s\S]*?)(<\/GeometryList>)/, (_, a, b, list: string, end) => `${a}5${b}${list.replace(/geometryModeFlags="\d+"/g, `geometryModeFlags="${lines}"`).replace(/<Construction value="\d"\/>/g, '')}${circle(ring)}${end}`);
  return zip(files, true);
}

describe('helper geometry marked only in its flags', { skip: !process.env.CK_WASM || !existsSync(FILE) }, () => {
  let wk: WorkerKernel, k: FcKernel;
  beforeAll(async () => { wk = await createWorkerKernel(process.env.CK_WASM!); k = wk as unknown as FcKernel; });
  afterAll(() => wk?.close());
  const volume = async (part: unknown) => { await k.request({ type: 'regen', tag: 'q', part } as never); return ((await k.request({ type: 'massProps', tag: 'q', bodies: true } as never)) as unknown as { result: { volume: number } }).result.volume; };
  let right = 0;

  it('stays a construction circle, and the block is the rectangle', async () => {
    const r = await openFcstd(k, await made(REAL, HELPER)), s = r.part.features.find((f) => f.type === 'sketch') as { entities: Array<{ type: string; construction?: boolean }> };
    expect(r.kind).toBe('full');
    expect(s.entities.filter((e) => e.type === 'circle').map((e) => e.construction)).toEqual([true]);
    expect(s.entities.filter((e) => e.type === 'line' && !e.construction)).toHaveLength(4);
    right = await volume(r.part);
  }, 60000);

  it('a circle in the place of the outline is told from the stored shape and never shown as full history', async () => {
    const r = await openFcstd(k, await made(HELPER, REAL));
    expect(r.kind).not.toBe('full');
    expect(await volume(r.part)).toBeCloseTo(right, 3);
  }, 60000);
});
