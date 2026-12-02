import { describe, expect, it } from 'vitest';
import { BODY_RULES, importSolidcraftDocument } from './import';

// Every document the importer builds is for the kernel's body rules 2 (join by default): see BODY_RULES.
const doc = (features: unknown[]) => ({ format: 'solidcraft/30', units: 'mm', params: [], features });

describe('bodyRules', () => {
  it('every part the importer returns or hands to the kernel carries bodyRules 2 (join by default): the result, the parts inside inserts, and the parts it rebuilds on the way', async () => {
    const seen: Array<{ who: string; part: Record<string, any> }> = [];
    const spy = (who: string) => (part: unknown) => { seen.push({ who, part: part as Record<string, any> }); };
    // a chamfer (edge resolver), a cylinder against a revolve's ring (the nudge's rebuilds), the volume check, in a design with a placed component
    const ringSk = { id: 1, name: 'RS', type: 'sketch', suppressed: false, plane: { type: 'origin', name: 'XY' }, sketch: { points: [{ id: 'origin', pos: [0, 0] }, { id: 'a', pos: [10, 0] }, { id: 'b', pos: [20, 0] }, { id: 'c', pos: [20, 10] }, { id: 'd', pos: [10, 10] }],
      curves: [{ id: 'l1', type: 'line', a: 1, b: 2 }, { id: 'l2', type: 'line', a: 2, b: 3 }, { id: 'l3', type: 'line', a: 3, b: 4 }, { id: 'l4', type: 'line', a: 4, b: 1 }], constraints: [] } };
    const ring = { id: 2, name: 'Ring', type: 'revolve', suppressed: false, sketch: 1, profiles: { type: 'all' }, axis: { type: 'sketch_axis', axis: 'x' }, angle: '360 deg', operation: 'new_body', body_names: ['B'] };
    const pin = { id: 3, name: 'Pin', type: 'cylinder', suppressed: false, base: [8, 5, -2], axis: [0, 0, 1], radius: '2', height: '4', operation: 'join', participants: ['B'] };
    const ch = { id: 4, name: 'Ch', type: 'chamfer', suppressed: false, edges: [[20, 5, 0]], distance: '0.5' };
    const leaf = { id: 5, name: 'Leaf', type: 'box', component: 7, corner: [0, 0, 0], length: '5', width: '5', height: '5', operation: 'new_body' };
    const r = await importSolidcraftDocument({ ...doc([ringSk, ring, pin, ch, leaf]), components: [{ id: 7, name: 'Leaf' }], occurrences: [{ id: 8, component: 7, name: 'Leaf:1', transform: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [50, 0, 0, 1]] }], assembly: { joints: [] } }, 'x', {
      resolver: async (part, pts) => { spy('resolver')(part); return pts.map((p) => ({ faces: ['a', 'b'], at: p })); },
      regenErrors: async (part) => { spy('regenErrors')(part); return []; },
    });
    const inserts = (r.part!.features as Array<Record<string, any>>).filter((x) => x.type === 'insertPart').map((x) => x.part);
    expect(inserts.length).toBe(1);
    expect(seen.map((x) => x.who).sort()).toEqual(['regenErrors', 'resolver']);
    for (const p of [r.part!, ...inserts, ...seen.map((x) => x.part)]) expect(p, JSON.stringify(p).slice(0, 80)).toMatchObject({ format: 'ck-part', bodyRules: BODY_RULES });
    expect(BODY_RULES).toBe(2);
    // the volume check of a file that keeps its original solid
    const vol: Array<Record<string, any>> = [];
    const step = { id: 6, name: 'Original', type: 'import', suppressed: true, file: 'x.step', step: 'ISO-10303-21; END-ISO-10303-21;' };
    await importSolidcraftDocument(doc([ringSk, ring, step]), 'x', { normalizeStep: async () => ({ ok: true, step: 'ISO-10303-21;', volume: 1 }), volumeOf: async (part) => { vol.push(part as never); return { volume: 1, errors: 0 }; } });
    expect(vol.length).toBe(1);
    expect(vol[0]).toMatchObject({ bodyRules: BODY_RULES });
  });
});
