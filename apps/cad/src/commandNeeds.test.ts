import { describe, expect, it } from 'vitest';
import './i18n';
import { CREATORS, creatorCommands } from './featureCreators';
import { NEEDS } from './commandNeeds';

const ctx = (doc: unknown) => ({ doc, selection: [], mode: 'face', box: null, edges: [], editing: null });
const cmds = (doc: unknown) => creatorCommands({ context: () => ctx(doc) } as never);

describe('a disabled creator command says what to do', () => {
  it('with no part open every one asks for a part, in words', () => {
    for (const c of cmds(null)) {
      expect(c.enabled?.(), c.id).toBe(false);
      expect(c.why?.(), c.id).toMatch(/part first/i);
    }
  });
  it('in an empty part, each command that is off has its own sentence (a refusal or a need), never the generic one', () => {
    const off = cmds({ features: [] }).filter((c) => !c.enabled?.());
    expect(off.length).toBeGreaterThan(20);
    for (const c of off) {
      const why = c.why?.();
      expect(why, c.id).toBeTruthy();
      expect(why, c.id).not.toMatch(/not available/i);
    }
  });
  it('every need belongs to a creator, and every creator that needs a pick has one', () => {
    const ids = new Set(CREATORS.map((k) => k.id));
    for (const id of Object.keys(NEEDS)) expect(ids.has(id), id).toBe(true);
    for (const c of cmds({ features: [] }).filter((x) => !x.enabled?.())) expect(NEEDS[c.id] || CREATORS.find((k) => k.id === c.id)?.refusal, c.id).toBeTruthy();
  });
});
