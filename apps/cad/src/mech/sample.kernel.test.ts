// The sample suspension on the real kernel: it builds, and every component the setup binds is one the assembly has.
import { readFileSync, writeFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { componentOfName, insertIds } from '../assembly/model';
import { sampleDoc, sampleSetup } from './sample';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

describe('the sample double wishbone', { skip: !process.env.CK_WASM }, () => {
  it('builds without errors and has a body for every bound component', async () => {
    const doc = sampleDoc(), s = await Session.open(doc);
    sessions.push(s);
    expect((await s.regenReport()).errors).toEqual([]);
    const ins = insertIds(doc as never);
    const have = new Set((await s.mesh()).faceIds.map((f: string) => componentOfName(f, ins)));
    for (const id of Object.values(sampleSetup().bind).flat()) expect(have, id).toContain(id);
  }, 120000);
});

describe('the bundled sample file', () => {
  it('is what sample.ts builds (regenerate with WRITE_SAMPLE=1)', () => {
    const file = 'apps/cad/public/samples/suspension-double-wishbone.ckpart', want = JSON.stringify(sampleDoc(), null, 1) + '\n';
    if (process.env.WRITE_SAMPLE) writeFileSync(file, want);
    expect(readFileSync(file, 'utf8')).toBe(want);
  });
});

describe('the sample wheel', () => {
  it('is centred on the wheel centre and narrow enough to see the linkage past it', () => {
    const wheel = (sampleDoc().features as unknown as { id: string; part: { features: { lines: number[][][] }[] } }[]).find((f) => f.id === 'F3')!;
    const [a, b] = wheel.part.features[0].lines[0];
    expect((a[1] + b[1]) / 2).toBe(sampleSetup().corner.wheelCentre[1]);
    expect(Math.abs(b[1] - a[1])).toBeLessThanOrEqual(50);
  });
});
