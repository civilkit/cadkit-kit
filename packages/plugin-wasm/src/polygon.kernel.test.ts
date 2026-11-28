// @vitest-environment node
// sketch.polygon.inscribed / sketch.polygon.circumscribed through the interpreter and our kernel: the M6 hex nut of the TechSquid nuts plugin (10 mm across flats, 5.2 mm thick).
// Run:  CK_WASM=<kernel wasm> vitest run packages/plugin-wasm/src/polygon.kernel.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AgentSession } from '../../agent-tools/src';
import { placeholderSnapshot } from '../../agent-tools/src/testing/placeholder-snapshot';
import { listBodies } from '../../agent-tools/src/bodies';
import { Interpreter, SUPPORTED, type Scratch } from './interpreter';

const on = !!process.env.CK_WASM;
let scratch: AgentSession;
beforeAll(async () => { if (on) scratch = await AgentSession.open({ wasmPath: process.env.CK_WASM, snapshotFn: placeholderSnapshot as never }); }, 120_000);
afterAll(async () => { await scratch?.close(); });
const scr: Scratch = { async build(script) { const r = await scratch.runScript(script, 'new'); if (!r.ok) throw new Error(`kernel refused: ${r.errors[0]?.message}`); return listBodies(scratch); } };

async function prism(command: string, args: object, depth: number, hole?: number) {
  const I = new Interpreter(scr);
  I.runSync('sketch.create', { name: 'S', plane: 'XY' });
  I.runSync(command, args);
  if (hole) I.runSync('sketch.circle.center', { center: [0, 0], diameter: hole });
  I.runSync('sketch.finish', {});
  I.runSync('solid.extrude', { distance: depth, name: 'Nut' });
  const rows = await scr.build(I.script({ part: 'X' }));
  return rows.find((r) => r.name === 'Nut')!;
}

describe.skipIf(!on)('regular polygons in a plugin sketch', () => {
  it('both commands are supported', () => {
    expect(SUPPORTED.has('sketch.polygon.circumscribed') && SUPPORTED.has('sketch.polygon.inscribed')).toBe(true);
  });
  it('a hexagon 10 across flats is exactly (sqrt(3) / 2) * 100 mm2', async () => {
    const b = await prism('sketch.polygon.circumscribed', { center: [0, 0], radius: 5, sides: 6 }, 1);
    expect(b.volume).toBeCloseTo((Math.sqrt(3) / 2) * 100, 3);
  });
  it('the M6 hex nut: 10 mm across flats, 5.2 mm thick, 5 mm bore', async () => {
    const b = await prism('sketch.polygon.circumscribed', { center: [0, 0], radius: 5, sides: 6 }, 5.2, 5);
    const hex = (Math.sqrt(3) / 2) * 10 * 10;                           // area of a hexagon 10 across flats
    expect(Math.abs(b.volume! / ((hex - Math.PI * 2.5 ** 2) * 5.2) - 1)).toBeLessThan(0.003);   // the bore is a circle: the listed volume of a curved face is good to about 0.1 %
    const w = [0, 1].map((i) => b.bbox!.max[i] - b.bbox!.min[i]).sort((x, y) => x - y);
    expect(w[0]).toBeCloseTo(10, 3);                                      // across flats
    expect(w[1]).toBeCloseTo(2 * 5 / Math.cos(Math.PI / 6), 3);           // across corners
  });
  it('an inscribed square of radius 5 is a 5 x sqrt(2) square, and a turn of 45 degrees makes it axis aligned', async () => {
    const a = await prism('sketch.polygon.inscribed', { center: [0, 0], radius: 5, sides: 4 }, 1);
    expect(a.volume).toBeCloseTo(50, 3);
    const b = await prism('sketch.polygon.inscribed', { center: [0, 0], radius: 5, sides: 4, angle: 45 }, 1);
    expect(b.bbox!.max[0] - b.bbox!.min[0]).toBeCloseTo(5 * Math.SQRT2, 3);
  });
  it('refuses fewer than three sides', async () => {
    const I = new Interpreter(scr);
    I.runSync('sketch.create', { name: 'S', plane: 'XY' });
    expect(() => I.runSync('sketch.polygon.inscribed', { center: [0, 0], radius: 5, sides: 2 })).toThrow(/3 to 256/);
    expect(() => I.runSync('sketch.polygon.inscribed', { center: [0, 0], radius: 5, sides: 50000000 })).toThrow(/3 to 256/);   // a huge count is refused, not allocated
  });
});

describe.skipIf(!on)('solid.revolve and appearance.assign', () => {
  const rect = (I: Interpreter) => { I.runSync('sketch.create', { name: 'S', plane: 'XY' }); I.runSync('sketch.line', { points: [[0, 0], [5, 0], [5, 10], [0, 10]], closed: true }); I.runSync('sketch.finish', {}); };
  it('a rectangle revolved about the sketch y axis is a cylinder; a half turn is half of it', async () => {
    const I = new Interpreter(scr);
    rect(I);
    I.runSync('solid.revolve', { axis: 'y', name: 'Rod' });
    const full = (await scr.build(I.script({ part: 'X' }))).find((r) => r.name === 'Rod')!;
    expect(Math.abs(full.volume! / (Math.PI * 25 * 10) - 1)).toBeLessThan(0.003);   // curved volumes are good to about 0.2 %
    const J = new Interpreter(scr);
    rect(J);
    J.runSync('solid.revolve', { axis: 'y', angle: 180, name: 'Half' });
    const half = (await scr.build(J.script({ part: 'X' }))).find((r) => r.name === 'Half')!;
    expect(Math.abs(half.volume! / (Math.PI * 25 * 10 / 2) - 1)).toBeLessThan(0.003);
  });
  it('the axis can be a line of the sketch, or the world Y axis lying in the sketch plane; a world axis off the plane is refused', () => {
    const I = new Interpreter(scr);
    rect(I);
    expect(() => I.runSync('solid.revolve', { axis: 'Z' })).toThrow(/does not lie in the sketch plane/);
    expect(() => I.runSync('solid.revolve', { axis: 'nonsense' })).toThrow(/not a line of the sketch/);
    expect(() => I.runSync('solid.revolve', {})).toThrow(/axis/);
    expect(() => I.runSync('solid.revolve', { axis: 'Y', angle2: 10 })).toThrow(/not supported yet/);
    expect(() => I.runSync('solid.revolve', { axis: 'Y', name: 'ok' })).not.toThrow();
  });
  it('appearance.assign colours whole bodies and a clear (no colour) takes the colour off', async () => {
    const I = new Interpreter(scr);
    rect(I);
    I.runSync('solid.revolve', { axis: 'y', name: 'Rod' });
    expect(I.runSync('appearance.assign', { bodies: ['Rod'], color: '#ff8800' })).toMatchObject({ assigned: 1 });
    expect(I.script({ part: 'X' })).toMatch(/appearance/);
    expect(I.runSync('appearance.assign', { bodies: ['Rod'] })).toMatchObject({ assigned: 0, cleared: 1 });
    expect(() => I.runSync('appearance.assign', { bodies: ['Missing'], color: '#fff' })).toThrow(/no body named/);
  });
});
