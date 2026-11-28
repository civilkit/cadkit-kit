// A library assembly keeps its Motion when it is inserted: the drivers and studies follow the mates to their new ids.
import { describe, expect, it } from 'vitest';
import { carriedMotion } from './insert';

const part = {
  version: 1,
  drivers: [{ mate: 'F101', min: 0, max: 90, value: 0 }, { mate: 'F104', min: -45, max: 45, value: 10 }],
  studies: [{ id: 's1', name: 'Open', duration: 2, loop: 'once', tracks: [{ driver: 'F101', keys: [{ t: 0, v: 0 }, { t: 2, v: 90 }] }, { driver: 'F104', keys: [{ t: 0, v: 0 }] }] }],
};
const ids = { F101: 'F5', F104: 'F8' };

describe('carriedMotion', () => {
  it('into an empty document: the mate ids in drivers and study tracks are the new ones, the rest is kept', () => {
    const m = carriedMotion(undefined, part, ids)!;
    expect((m.drivers as Array<{ mate: string }>).map((d) => d.mate)).toEqual(['F5', 'F8']);
    expect(m.drivers).toMatchObject([{ min: 0, max: 90, value: 0 }, { min: -45, max: 45, value: 10 }]);
    const s = (m.studies as Array<{ id: string; name: string; tracks: Array<{ driver: string; keys: unknown[] }> }>)[0];
    expect(s).toMatchObject({ id: 's1', name: 'Open', duration: 2 });
    expect(s.tracks.map((t) => t.driver)).toEqual(['F5', 'F8']);
    expect(s.tracks[0].keys).toEqual([{ t: 0, v: 0 }, { t: 2, v: 90 }]);
    expect(part.drivers[0].mate).toBe('F101');   // the library's own copy is untouched
  });
  it('into a document that has Motion: its own stays, the part\'s drivers are added, a taken study id gets a free one', () => {
    const own = { version: 1, drivers: [{ mate: 'F3', min: 0, max: 110, value: 0 }], studies: [{ id: 's1', name: 'Mine', tracks: [] }] };
    const m = carriedMotion(own, part, ids)!;
    expect((m.drivers as Array<{ mate: string }>).map((d) => d.mate)).toEqual(['F3', 'F5', 'F8']);
    expect((m.studies as Array<{ id: string }>).map((s) => s.id)).toEqual(['s1', 's1_2']);
  });
  it('a part without Motion changes nothing', () => {
    expect(carriedMotion(undefined, undefined, ids)).toBeNull();
    expect(carriedMotion(undefined, { version: 1, drivers: [] }, ids)).toBeNull();
  });
});
