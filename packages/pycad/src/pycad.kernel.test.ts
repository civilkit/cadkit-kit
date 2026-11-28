import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { readFileSync } from 'node:fs';
import { importPyCad } from './index';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
const facts = async (src: string) => {
  const r = importPyCad(src);
  const s = await Session.open(r.part as unknown as PartDoc); sessions.push(s);
  return s.facts();
};
const PRE = 'import sand3d as s3d\n';

describe('Python CAD programs against the kernel', { skip: !process.env.CK_WASM }, () => {
  it('a box is its size and sits on the ground plane, centred', async () => {
    const f = await facts(PRE + 'W = 40\ns3d.box("Plate", W, 20, 5)\n');
    expect(f.volume).toBeCloseTo(4000, 6);
    expect(f.box?.min.map((v) => +v.toFixed(6))).toEqual([-20, -10, 0]);
    expect(f.box?.max.map((v) => +v.toFixed(6))).toEqual([20, 10, 5]);
  });
  it('a boss joined on top and a through hole', async () => {
    const f = await facts(PRE + `b = s3d.box("Base", 40, 20, 5)
c = s3d.at(s3d.cylinder("Boss", 10, 8), z=5)
s3d.join(b, c)
s3d.hole(b, 4, on=[0, 0])
`);
    const exp = 4000 + Math.PI * 25 * 8 - Math.PI * 4 * 13;
    expect(f.volume).toBeCloseTo(exp, 2);
  });
  it('the two-link arm rebuilds in the kernel with three bodies and its hinges', async () => {
    const r = importPyCad(readFileSync(process.cwd() + '/packages/pycad/samples/two_link_arm.py', 'utf8'), 'arm.py');
    const s = await Session.open(r.part as unknown as PartDoc); sessions.push(s);
    const f = await s.facts();
    expect(f.volume).toBeGreaterThan(80 * 60 * 12);
    expect((r.part.features as Array<{ type: string }>).filter((x) => x.type === 'mate')).toHaveLength(2);
  });
});
