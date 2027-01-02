// The sample seated press let go under gravity, on the real kernel: at the first instant the arm turns as m g d / I about its pivot says.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { densitiesFor, dynamicsRequest, runDynamics, type MatesReport } from './dynamics';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

describe('a motion under gravity against the real kernel', { skip: !process.env.CK_WASM }, () => {
  it('the seated press arm starts with the angular acceleration its mass, centre and inertia give', async () => {
    const doc = JSON.parse(readFileSync('apps/cad/public/samples/assembly-seated-press.ckpart', 'utf8')) as PartDoc;
    const s = await Session.open(doc); sessions.push(s);
    const parts = doc.features.filter((f) => f.type === 'insertPart').map((f) => String(f.id));
    const { densities } = densitiesFor(parts, () => 2700);
    const mates = (await s.mbdFromMates({ densities })) as unknown as MatesReport;
    const q = dynamicsRequest(mates, { duration: 0.2, up: 'z' });
    if (!q.ok) throw new Error(JSON.stringify(q.blockers));
    const run = (await s.mbdRun(q.request as never)) as unknown as { frames: Array<{ t: number; bodies: Array<{ angularAcceleration: number[] }> }> };
    expect(run.frames.length).toBeGreaterThan(5);
    const hinge = mates.joints[0]!, b = mates.bodies[hinge.a!]!, n = Math.hypot(...hinge.axis!), a = hinge.axis!.map((v) => v / n);
    const r = b.centre!.map((v, i) => v - hinge.at[i]!), along = r[0]! * a[0]! + r[1]! * a[1]! + r[2]! * a[2]!;
    const [xx, yy, zz, xy, xz, yz] = b.inertia! as number[];
    const Ia = a[0]! * (xx! * a[0]! + xy! * a[1]! + xz! * a[2]!) + a[1]! * (xy! * a[0]! + yy! * a[1]! + yz! * a[2]!) + a[2]! * (xz! * a[0]! + yz! * a[1]! + zz! * a[2]!);
    const I = Ia + b.mass! * (r[0]! ** 2 + r[1]! ** 2 + r[2]! ** 2 - along ** 2);
    const torque = b.mass! * 9806.65 * (a[0]! * -r[1]! + a[1]! * r[0]!);   // axis . (r x (0, 0, -g)), in kg mm^2/s^2
    const alpha = ((torque / I) * 180) / Math.PI;
    const got = run.frames[0]!.bodies[hinge.a!]!.angularAcceleration, gotAlong = got[0]! * a[0]! + got[1]! * a[1]! + got[2]! * a[2]!;
    expect(Math.abs(alpha)).toBeGreaterThan(1);
    expect(gotAlong / alpha).toBeCloseTo(1, 2);
  }, 600000);
  it('a run the kernel gives up on is reported with its reason (a load on an arm with no mass)', async () => {
    const doc = JSON.parse(readFileSync('apps/cad/public/samples/assembly-seated-press.ckpart', 'utf8')) as PartDoc;
    const s = await Session.open(doc); sessions.push(s);
    const parts = doc.features.filter((f) => f.type === 'insertPart').map((f) => String(f.id));
    const out = await runDynamics({
      parts: () => parts, densityOf: () => 2700, up: () => 'z',
      mates: async (d) => (await s.mbdFromMates({ densities: d })) as unknown as MatesReport,
      run: async (q) => (await s.mbdRun({ ...q, bodies: q.bodies.map((b) => ({ ...b, mass: 0, inertia: [0, 0, 0, 0, 0, 0] })), loads: [{ body: 0, at: [300, 0, 500], force: [0, 0, -100] }] } as never)) as never,
    }, 1);
    expect(out.kind).not.toBe('blocked');
    expect((out as { message?: string }).message).toMatch(/F2|body|mass/i);
  }, 600000);
});
