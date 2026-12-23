import { describe, expect, it } from 'vitest';
import { planDrop } from './drop';
import { openMany } from './openMany';

describe('several files at once', () => {
  it('opens parts, STEP and SolidCraft files each on their own', () => {
    expect(planDrop(['a.ckpart', 'b.step', 'c.solidcraft'])).toEqual({ action: 'many' });
    expect(planDrop(['a.ckpart', 'b.ckpart'])).toEqual({ action: 'many' });
  });
  it('refuses a mix with a file that goes into the open part', () => {
    expect(planDrop(['a.ckpart', 'b.stl'])).toEqual({ action: 'multiple' });
    expect(planDrop(['a.dxf', 'b.dxf'])).toEqual({ action: 'multiple' });
  });
  it('keeps an OBJ with its material file as one', () => {
    expect(planDrop(['m.obj', 'm.mtl']).action).toBe('open');
  });
});

describe('openMany', () => {
  it('opens each in turn by its kind and stops when no tab is left', async () => {
    const log: string[] = [];
    let room = 3;
    const doc = (name: string) => ({ name, text: async () => name, bytes: async () => new Uint8Array() });
    await openMany([doc('a.ckpart'), doc('b.step'), doc('c.sc'), doc('d.ckpart')], {
      noRoom: () => room-- === 0,
      openPart: async (_t, n) => { log.push('part ' + n); },
      importStep: async (_t, n) => { log.push('step ' + n); },
      importSolidcraft: async (_b, n) => { log.push('sc ' + n); },
    });
    expect(log).toEqual(['part a.ckpart', 'step b.step', 'sc c.sc']);
  });
});
