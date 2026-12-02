// split, fillet, shell on a loft and placement after transform, built by the kernel: volumes and validity
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { readFileSync } from 'node:fs';
import { importPyCad } from './index';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
const PRE = 'import sand3d as s3d\n';
/** one part (or the first part of an assembly) built: regen errors, facts, validity */
const build = async (src: string, part = 0) => {
  const r = importPyCad(PRE + src);
  const doc = (r.part as { kind?: string }).kind === 'assembly' ? (r.part.features as Array<{ type: string; part: PartDoc }>).filter((f) => f.type === 'insertPart')[part].part : (r.part as unknown as PartDoc);
  const s = await Session.open(doc); sessions.push(s);
  const errors = (await s.regenReport()).errors, f = await s.facts(), v = await s.validate();
  return { r, errors, f, valid: v.ok && v.issues.length === 0, issues: v.issues.map((i) => i.code) };
};
// the dome of a mouse: a loft through seven superellipse stations, laid along -y
const HULL = `L, W, H = 120, 66, 40
STATIONS = [(0, 0.55, 0.30), (0.07, 0.80, 0.55), (0.25, 0.97, 0.85), (0.45, 1.0, 1.0), (0.72, 0.93, 0.80), (0.93, 0.76, 0.45), (1.0, 0.55, 0.24)]
def hull(name, grow=0):
    secs = [s3d.station(-grow + (L + 2 * grow) * u, W * w + 2 * grow, 2 * (H * h + grow), n=2.4) for u, w, h in STATIONS]
    return s3d.transform(s3d.loft(name, *secs), rx=90)
`;

describe('split() against the kernel', { skip: !process.env.CK_WASM }, () => {
  it('a box split by a level plane: below, above and both', async () => {
    const lo = await build('b = s3d.box("B", 40, 30, 20)\ns3d.split(b, s3d.Frame((0, 0, 8)), keep="below")\n');
    expect(lo.errors).toEqual([]);
    expect(lo.f.volume).toBeCloseTo(40 * 30 * 8, 6);
    expect(lo.f.box!.max[2]).toBeCloseTo(8, 6);
    expect(lo.valid).toBe(true);
    const hi = await build('b = s3d.box("B", 40, 30, 20)\ns3d.split(b, s3d.Frame((0, 0, 8)))\n');
    expect(hi.f.volume).toBeCloseTo(40 * 30 * 12, 6);
    expect(hi.f.box!.min[2]).toBeCloseTo(8, 6);
    const both = await build('b = s3d.box("B", 40, 30, 20)\ng = s3d.split(b, s3d.Frame((0, 0, 8)), keep="both")\ns3d.assembly("a", g)\n');
    expect(both.errors).toEqual([]);
    expect(both.f.solids).toBe(2);
    expect(both.f.volume).toBeCloseTo(40 * 30 * 20, 6);
    expect(both.valid).toBe(true);
  });
  it('a ball split by a tilted plane, then moved: the cap above the plane, and the cut goes with the ball', async () => {
    const b = await build('ball = s3d.split(s3d.sphere("ball", 40), s3d.Frame((0, 0, 25), (0, 1, 1)))\ns3d.at(ball, x=60)\n');
    expect(b.errors).toEqual([]);
    const h = 20 - 5 / Math.SQRT2;
    expect(b.f.volume).toBeCloseTo((Math.PI * h * h * (60 - h)) / 3, 1);
    expect(b.f.box!.min[0]).toBeGreaterThan(40);
    expect(b.valid).toBe(true);
  });
  it('a loft split along its length: the half above the table, then top and base as two bodies', async () => {
    const half = await build(HULL + 'h = s3d.split(hull("dome"), s3d.Frame((0, 0, 0)))\n');
    expect(half.errors).toEqual([]);
    expect(half.valid).toBe(true);
    expect(half.f.box!.min[2]).toBeCloseTo(0, 6);
    const two = await build(HULL + 'h = s3d.split(hull("dome"), s3d.Frame((0, 0, 0)))\ng = s3d.split(h, s3d.Frame((0, 0, 12)), keep="both")\ns3d.assembly("m", g)\n');
    expect(two.errors).toEqual([]);
    expect(two.f.solids).toBe(2);
    expect(two.valid).toBe(true);
    expect(two.f.volume! / half.f.volume!).toBeCloseTo(1, 6);
  }, 120_000);
});

// the volume a round of radius r takes off a circular rim of radius R (Pappus: the corner outside the quarter circle, turned about the axis)
const rimRound = (R: number, r: number): number => 2 * Math.PI * (R - (r * (5 / 6 - Math.PI / 4)) / (1 - Math.PI / 4)) * r * r * (1 - Math.PI / 4);

describe('fillet() on shapes other than a box, against the kernel', { skip: !process.env.CK_WASM }, () => {
  it('the rim of a cylinder, a slot extruded, a tube: exact volume on the cylinder, valid solids', async () => {
    const c = await build('c = s3d.fillet(s3d.cylinder("c", 30, 20), 3, edges="top")\n');
    expect(c.errors).toEqual([]);
    expect(c.f.volume).toBeCloseTo(Math.PI * 225 * 20 - rimRound(15, 3), 2);
    expect(c.valid).toBe(true);
    const all = await build('c = s3d.fillet(s3d.cylinder("c", 30, 20), 3)\n');
    expect(all.f.volume).toBeCloseTo(Math.PI * 225 * 20 - 2 * rimRound(15, 3), 2);
    for (const src of ['c = s3d.fillet(s3d.extrude("c", s3d.slot(40, 16), 12), 2)\n', 'c = s3d.fillet(s3d.tube("c", 30, 20, 12), 1.5, edges="top")\n', 'c = s3d.soften(s3d.box("c", 30, 20, 10), 2)\n']) {
      const x = await build(src);
      expect(x.errors, src).toEqual([]);
      expect(x.valid, src).toBe(true);
    }
  });
  it('a turned shape: the top rim exactly, and all its edges', async () => {
    const REV = 'c = s3d.revolve("c", [(0, 0), (20, 0), (20, 10), (8, 10), (8, 25), (0, 25)])\n';
    const plain = Math.PI * (400 * 10 + 64 * 15);
    const top = await build(REV + 's3d.fillet(c, 2, edges="top")\n');
    expect(top.errors).toEqual([]);
    expect(top.f.volume).toBeCloseTo(plain - rimRound(8, 2), 2);
    expect(top.valid).toBe(true);
    const all = await build(REV + 's3d.fillet(c, 2)\n');
    expect(all.errors).toEqual([]);
    expect(all.valid).toBe(true);
    // two convex rims and the step's outer rim lose material, the inner corner of the step gains some
    expect(all.f.volume).toBeLessThan(plain - rimRound(8, 2) - rimRound(20, 2));
    const cone = await build('c = s3d.fillet(s3d.cone("c", 30, 20, 10), 1.5)\n');
    expect(cone.errors).toEqual([]);
    expect(cone.valid).toBe(true);
  });
  it('a loft as its maker left it: smooth rims and polygon edges are rounded and the solid is valid; rounded before a split it stays valid', async () => {
    for (const [src, less] of [
      ['c = s3d.loft("c", s3d.station(0, 30, 30), s3d.station(20, 40, 40), s3d.station(40, 24, 24))\ns3d.fillet(c, 2)\n', 39358.995],
      ['c = s3d.loft("c", s3d.station(0, 30, 20, n=2.4), s3d.station(20, 40, 30, n=2.4), s3d.station(40, 24, 18, n=2.4))\ns3d.fillet(c, 2, edges="top")\n', 30850.918],
      ['c = s3d.loft("c", s3d.at(s3d.rect(30, 20), z=0), s3d.at(s3d.rect(20, 14), z=25))\ns3d.fillet(c, 1.5)\n', 10750],
      ['c = s3d.loft("c", s3d.at(s3d.rect(30, 20), z=0), s3d.at(s3d.rect(20, 14), z=25))\ns3d.chamfer(c, 1.5, edges="top", d2=3)\n', 10750],
    ] as const) {
      const x = await build(src);
      expect(x.errors, src).toEqual([]);
      expect(x.valid, src + x.issues.join(',')).toBe(true);
      expect(x.f.volume, src).toBeLessThan(less - 5);
      expect(x.f.volume, src).toBeGreaterThan(less * 0.97);
    }
    const dome = await build(HULL + 'h = hull("dome")\ns3d.fillet(h, 6)\ns3d.split(h, s3d.Frame((0, 0, 0)))\n');
    expect(dome.errors).toEqual([]);
    expect(dome.valid, dome.issues.join(',')).toBe(true);
    // the other order is left sharp by the importer, with the reason, and the solid is still valid
    const late = await build(HULL + 'h = hull("dome")\ns3d.split(h, s3d.Frame((0, 0, 0)))\ns3d.fillet(h, 6)\n');
    expect(late.r.report.skipped.join(' ')).toMatch(/after it was cut or split was not made/);
    expect(late.errors).toEqual([]);
    expect(late.valid).toBe(true);
    expect(late.f.volume!).toBeGreaterThan(dome.f.volume!);
  }, 180_000);
});

describe('shell() on a loft, against the kernel', { skip: !process.env.CK_WASM }, () => {
  it('a closed shell of the dome is the dome minus the dome drawn in by the wall, to the last digit; split above the table it is an open shell', async () => {
    const byHand = await build(HULL + 'h = s3d.cut(hull("h"), hull("inside", -2))\n');
    const shell = await build(HULL + 'h = s3d.shell(hull("h"), 2)\n');
    expect(shell.errors).toEqual([]);
    expect(shell.valid, shell.issues.join(',')).toBe(true);
    expect(shell.f.volume).toBeCloseTo(byHand.f.volume!, 6);
    const whole = await build(HULL + 'h = hull("h")\n');
    expect(shell.f.volume!).toBeLessThan(whole.f.volume! * 0.2);
    for (const k of ['min', 'max'] as const) shell.f.box![k].forEach((v, i) => expect(v).toBeCloseTo(whole.f.box![k][i], 9));
    const top = await build(HULL + 'h = s3d.shell(hull("h"), 2)\ns3d.split(h, s3d.Frame((0, 0, 12.3)))\n');
    expect(top.errors).toEqual([]);
    expect(top.valid, top.issues.join(',')).toBe(true);
    expect(top.f.solids).toBe(1);
    expect(top.f.box!.min[2]).toBeCloseTo(12.3, 6);
  }, 180_000);
  it('a cup: a round loft open at the top, and one open at both ends (a sleeve); rounded at the foot first', async () => {
    const LOFT = 'c = s3d.loft("c", s3d.station(0, 30, 30), s3d.station(20, 40, 40), s3d.station(40, 24, 24))\n';
    const solid = await build(LOFT);
    const cup = await build(LOFT + 's3d.shell(c, 2, open="top")\n');
    const sleeve = await build(LOFT + 's3d.shell(c, 2, open="top bottom")\n');
    const closed = await build(LOFT + 's3d.shell(c, 2)\n');
    for (const x of [cup, sleeve, closed]) { expect(x.errors).toEqual([]); expect(x.valid, x.issues.join(',')).toBe(true); for (const k of ['min', 'max'] as const) x.f.box![k].forEach((v, i) => expect(v).toBeCloseTo(solid.f.box![k][i], 9)); }
    expect(sleeve.f.volume!).toBeLessThan(cup.f.volume!);
    expect(cup.f.volume!).toBeLessThan(closed.f.volume!);
    expect(closed.f.volume!).toBeLessThan(solid.f.volume! * 0.35);
    const foot = await build(LOFT + 's3d.fillet(c, 3, edges="bottom")\ns3d.shell(c, 2, open="top")\n');
    expect(foot.errors).toEqual([]);
    expect(foot.valid, foot.issues.join(',')).toBe(true);
    expect(foot.f.volume!).toBeLessThan(cup.f.volume!);
  }, 120_000);
});

describe('at() after transform(), against the kernel', { skip: !process.env.CK_WASM }, () => {
  it('a wheel turned onto its side and then placed stands where at() says', async () => {
    const w = await build('w = s3d.cylinder("wheel", 20, 6)\nw = s3d.transform(w, ry=90)\nw = s3d.at(w, y=-50, z=30)\n');
    expect(w.errors).toEqual([]);
    expect(w.f.volume).toBeCloseTo(Math.PI * 100 * 6, 1);
    // its axis is along x (from 0 to 6), its middle at y = -50, z = 30
    expect(w.f.box!.min.map((v) => Math.round(v))).toEqual([0, -60, 20]);
    expect(w.f.box!.max.map((v) => Math.round(v))).toEqual([6, -40, 40]);
  });
});

describe('the mouse (samples/mouse.py), against the kernel', { skip: !process.env.CK_WASM }, () => {
  it('six valid bodies; the same volumes as the program written with the workarounds, but for the rounded nose and tail of the base', async () => {
    const r = importPyCad(readFileSync(process.cwd() + '/packages/pycad/samples/mouse.py', 'utf8'), 'mouse.py');
    const parts = (r.part.features as Array<{ type: string; name: string; part: PartDoc }>).filter((f) => f.type === 'insertPart');
    // the volumes of the workaround program (cut with a second loft for the wall, slabs for the splits), measured with the same kernel: base 84191.69 before its fillet
    const want: Record<string, [number, number]> = { lower_body: [84176.9, 0.5], top_shell: [18036.07, 0.05], scroll_wheel: [2595.09, 0.05], dpi_button: [898.82, 0.05], side_button_0: [910.22, 0.05], side_button_1: [907.97, 0.05] };
    let total = 0;
    for (const p of parts) {
      const s = await Session.open(p.part); sessions.push(s);
      expect((await s.regenReport()).errors, p.name).toEqual([]);
      const f = await s.facts(), v = await s.validate();
      expect(f.solids, p.name).toBe(1);
      expect(v.ok && v.issues.length === 0, `${p.name} ${v.issues.map((i) => i.code).join(',')}`).toBe(true);
      expect(Math.abs(f.volume! - want[p.name][0]), `${p.name} ${f.volume}`).toBeLessThan(want[p.name][1]);
      total += f.volume!;
      if (p.name === 'scroll_wheel') { expect(f.box!.min.map((c) => +c.toFixed(1))).toEqual([-3.6, -107.5, 10]); expect(f.box!.max.map((c) => +c.toFixed(1))).toEqual([3.6, -84.5, 33]); }
      if (p.name === 'top_shell') expect(f.box!.min[2]).toBeCloseTo(12.3, 6);
    }
    expect(total).toBeGreaterThan(107520);
    expect(total).toBeLessThan(107539.86);   // the workaround's total: the fillet of the base's nose and tail takes about 15 mm3 off
  }, 300_000);
});
