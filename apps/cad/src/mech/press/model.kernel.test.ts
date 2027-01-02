// The press model against the real solver: a lever whose answer is the lever rule, and an assembly's own mates. Needs CK_WASM.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory } from '../../controller';
import { pressCurve, pressRequest, type Joints, type Press } from './model';
import type { Run } from '../suspension';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

async function open(doc: PartDoc, made?: (c: Controller) => void): Promise<Session> {
  const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
  const controller = new Controller({ store: createStore(), view: { setBody() {}, setHighlight() {}, setSketchEdit() {} }, kernel });
  await controller.load(doc);
  made?.(controller);
  return sessions.at(-1)!;
}
const door = () => JSON.parse(readFileSync('apps/cad/public/samples/assembly-hinge-door.ckpart', 'utf8')) as PartDoc;

// a see-saw press: pivot at the origin, seat 400 mm behind it, handle 600 mm in front
const lever: Joints = { bodies: [{ name: 'F2', components: ['F2'], origin: [0, 0, 0] }], joints: [{ type: 'hinge', a: 0, b: null, at: [0, 0, 0], axis: [0, 1, 0], mate: 'F9' }], unmapped: [] };
const press: Press = { joint: 'F9', from: -30, to: 30, weight: { component: 'F2', at: [-400, 0, 0], kg: 80 }, handle: { component: 'F2', at: [600, 0, 0] } };

describe.skipIf(!process.env.CK_WASM)('a press solved by the kernel', () => {
  it('the handle force of a straight lever is the weight times the ratio of the arms, along its path', async () => {
    const s = await open(door());
    const q = pressRequest(lever, press, 'z');
    if (!q.ok) throw new Error(q.why);
    const points = pressCurve(lever, press, await s.mbdRun(q.request as never) as unknown as Run);
    expect(points.length).toBe(q.request.steps);
    // the weight's arm shortens with the cosine of the lever's angle; the handle's path is a circle, so its arm stays 600
    for (const p of points) expect(Math.abs(p.handle!)).toBeCloseTo((80 * 9.80665 * 400 * Math.cos((p.x * Math.PI) / 180)) / 600, 0);
    expect(points[0]!.x).toBeCloseTo(-30);
    expect(points.at(-1)!.x).toBeCloseTo(30);
  });
  it('the app reads the joints of a sample assembly through its controller', async () => {
    let app!: Controller;
    await open(door(), (c) => { app = c; });
    const joints = (await app.mbdFromMates()) as unknown as Joints;
    expect(joints.joints.map((j) => [j.type, j.mate])).toEqual([['hinge', 'F3']]);
    expect([joints.joints[0]!.min, joints.joints[0]!.max]).toEqual([0, 110]);
  });
  it('drives a hinge read from the assembly mates and gives the torque there', async () => {
    const s = await open(door());
    const joints = (await s.mbdFromMates()) as unknown as Joints;
    const hinge = joints.joints.find((j) => j.type === 'hinge')!;
    const leaf = joints.bodies[hinge.a!]!;
    // the leaf's hinge stands upright: pull sideways (up = y) so that the weight has a lever arm
    const weight = { component: leaf.components[0]!, at: [hinge.at[0] + 50, hinge.at[1], hinge.at[2]] as [number, number, number], kg: 10 };
    const q = pressRequest(joints, { joint: hinge.mate, from: 0, to: 60, weight }, 'y');
    if (!q.ok) throw new Error(q.why);
    const points = pressCurve(joints, { joint: hinge.mate, from: 0, to: 60, weight }, await s.mbdRun(q.request as never) as unknown as Run);
    expect(points.length).toBe(q.request.steps);
    // 10 kg at 50 mm: 4903 N mm at the assembled position, falling with the cosine as the leaf swings
    expect(Math.abs(points[0]!.effort)).toBeCloseTo(10 * 9.80665 * 50, -1);
    expect(Math.abs(points.at(-1)!.effort)).toBeCloseTo(10 * 9.80665 * 50 * 0.5, -1);
    expect(points[0]!.handle).toBeUndefined();
  });
  it('the sample seated press: its pivot is read, and the handle force is the weight times the arms', async () => {
    let app!: Controller;
    const doc = JSON.parse(readFileSync('apps/cad/public/samples/assembly-seated-press.ckpart', 'utf8')) as PartDoc & { mechanism: { press: Press } };
    const s = await open(doc, (c) => { app = c; });
    const joints = (await app.mbdFromMates()) as unknown as Joints;
    expect(joints.unmapped).toEqual([]);
    expect(joints.joints.map((j) => [j.type, j.mate])).toEqual([['hinge', 'F3']]);
    const p = doc.mechanism.press;
    const q = pressRequest(joints, p, 'z');
    if (!q.ok) throw new Error(q.why);
    const points = pressCurve(joints, p, await s.mbdRun(q.request as never) as unknown as Run);
    expect(points).toHaveLength(q.request.steps);
    // as modelled: the weight 340 mm behind the pivot, the handle at (605, 160) from it, turning about the pivot
    const middle = points[(points.length - 1) / 2]!;
    expect(middle.x).toBeCloseTo(0);
    expect(Math.abs(middle.handle!)).toBeCloseTo((80 * 9.80665 * 340) / Math.hypot(605, 160), 0);
  });
});
