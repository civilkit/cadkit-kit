import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { DEFAULT_BIKE, bikeFeatures, type BikeParams } from './bikeGear';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

const docOf = (p: BikeParams) => ({ format: 'ck-part', version: 1, name: 'bike', features: bikeFeatures(p, 1), seq: 400, rollback: null, material: 'steel', counters: {} });
const build = async (p: BikeParams) => {
  const t0 = Date.now();
  const s = await Session.open(docOf(p) as unknown as PartDoc); sessions.push(s);
  const rep = await s.verify();
  const facts = (await s.facts()) as { solids: number };
  const errs = rep.regen.errors as Array<[string, { code: string }]>;
  if (errs.length) console.log('ERRS', errs.map(([i, e]) => i + ':' + e.code).join(' '));
  const mass = errs.length ? ({ volume: 0 } as { volume: number }) : await s.massProps({ bodies: true });
  return { rep, ms: Date.now() - t0, facts, mass, s };
};
const only = (over: Partial<BikeParams>): BikeParams => ({ ...DEFAULT_BIKE, ...over });

describe('bike gears against the real kernel', { skip: !process.env.CK_WASM }, () => {
  it('a chainring alone builds as one solid with holes', async () => {
    const r = await build(only({ cassette: { ...DEFAULT_BIKE.cassette, on: false } }));
    console.log('BIKE ring', JSON.stringify(r.rep.regen.errors).slice(0, 300), 'ms', r.ms, 'solids', r.facts.solids, 'vol', r.mass.volume);
    expect(r.rep.regen.errors).toEqual([]);
    expect(r.facts.solids).toBe(1);
  }, 120000);
  it('the cassette builds one solid per sprocket', async () => {
    const r = await build(only({ ring: { ...DEFAULT_BIKE.ring, on: false } }));
    console.log('BIKE cassette', JSON.stringify((r.rep.regen.errors as Array<[string, {code: string}]>).map(([i, e]) => i + ':' + e.code)).slice(0, 600), 'ms', r.ms, 'solids', r.facts.solids);
    expect(r.rep.regen.errors).toEqual([]);
    expect(r.facts.solids).toBe(DEFAULT_BIKE.cassette.teeth.length);
  }, 120000);
  for (const mode of ['simple', 'links'] as const) {
    it(`the chain (${mode}) builds`, async () => {
      const r = await build(only({ chain: { ...DEFAULT_BIKE.chain, mode } }));
      const bodies = (r.mass as { bodies?: Array<{ volume: number; com: number[] }> }).bodies ?? [];
      const chain = bodies.slice(DEFAULT_BIKE.cassette.teeth.length + 1);   // the ring and the cassette come first
      const vol = chain.reduce((a, b) => a + b.volume, 0);
      const com = [0, 1, 2].map((k) => chain.reduce((a, b) => a + b.volume * b.com[k], 0) / vol);
      console.log('BIKE chain com', mode, com.map((v) => Math.round(v * 10) / 10).join(' '), 'bodies', chain.length, 'vol', Math.round(vol));
      expect(com[0]).toBeGreaterThan(150); expect(com[0]).toBeLessThan(300);   // between the axles
      expect(Math.abs(com[2])).toBeLessThan(15);   // on the axle line (the sketch's y runs to -Z)
      expect(Math.abs(com[1])).toBeGreaterThan(15); expect(Math.abs(com[1])).toBeLessThan(25);   // in the plane of the 15T sprocket, along the axle (Y)
      console.log('BIKE chain', mode, JSON.stringify(r.rep.regen.errors).slice(0, 400), 'ms', r.ms, 'solids', r.facts.solids);
      expect(r.rep.regen.errors).toEqual([]);
    }, 300000);
  }
});
