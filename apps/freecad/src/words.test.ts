import { describe, expect, it } from 'vitest';
import { DRAWN_ONLY } from '@kit/fcstd';
import { because, countLine, headline, kindOf, stepNote, typeName } from './words';

describe('words of the page', () => {
  it('parts drawn from their stored shape are told, and are no history', () => {
    const step = (drawn: boolean, type = 'Part::FeaturePython') => ({ fc: 'a', label: 'a', type, state: 'rebuilt' as const, ...(drawn ? { drawn: true as const } : {}) }), held = { fc: 'b', label: 'b', type: '', state: 'held' as const };
    const all = { kind: 'full' as const, reason: DRAWN_ONLY, steps: [step(true), step(false, 'App::Part')], drawn: 1 };
    expect([headline(all), kindOf(all), because(all).text]).toEqual(['Drawn from its shape', 'drawn', 'The file has no history for it; its sizes can be changed']);
    expect(headline({ ...all, drawn: 8, imported: 16 })).toBe('8 parts were drawn from their shape, 16 parts are imported solids');
    const some = { kind: 'full' as const, steps: [step(true), step(false)], drawn: 1 };
    expect([headline(some), kindOf(some), headline({ ...some, drawn: 7, imported: 2 })]).toEqual(['Full history, 1 part was drawn from its shape', 'full', 'Full history, 2 parts are imported solids, 7 parts were drawn from their shape']);
    expect(headline({ kind: 'partial', upTo: 'Pad', steps: [step(false), step(true), held], drawn: 1 })).toBe('History up to Pad, 1 part was drawn from its shape, the rest as an exact solid');
    expect(headline({ kind: 'partial', upTo: 'a', steps: [step(true), held], drawn: 1 })).toBe('1 part was drawn from its shape, the rest is an exact solid');
    expect(stepNote(step(true)).text).toBe('Drawn from its shape, without a history in the file');
  });
  it('sketches that stay in their place are counted and named', () => {
    const sk = (label: string) => ({ sketch: label, label, why: 'the face it was on is not on the rebuilt body' }), full = { kind: 'full' as const, steps: [] };
    expect(headline({ ...full, notFollowing: [sk('A')] })).toBe("Full history, 1 sketch doesn't follow its face");
    expect(headline({ ...full, imported: 1, notFollowing: [sk('A'), sk('B')] })).toBe("Full history, 1 part is an imported solid, 2 sketches don't follow their face");
    expect(headline({ kind: 'partial', upTo: 'Pad', steps: [], notFollowing: [sk('A')] })).toBe("History up to Pad, the rest as an exact solid, 1 sketch doesn't follow its face");
    expect(because({ ...full, notFollowing: [sk('A')] })).toEqual({ text: 'A: stays in its place when a size below changes', details: 'A stays in its place: the face it was on is not on the rebuilt body' });
    expect(because({ ...full, notFollowing: ['A', 'B', 'C', 'D', 'E'].map(sk) }).text).toBe('A, B, C and 2 more: they stay in their places when a size below changes');
    expect(because({ kind: 'partial', reason: 'Loft: no', steps: [{ fc: 'L', label: 'Loft', type: '', state: 'held' }], notFollowing: [sk('A')] })).toMatchObject({ text: 'Loft: no', details: expect.stringContaining('A stays in its place') });
    expect(because({ ...full, notFollowing: [] }).text).toBe('');
  });
  it('one of the results, with the reason', () => {
    expect(headline({ kind: 'full', steps: [] })).toBe('Full history');
    expect(headline({ kind: 'none', steps: [], unchecked: true })).toBe('Not fully checked'); expect(headline({ kind: 'none', steps: [] })).toBe('Not opened');
    const some = { kind: 'none' as const, steps: [], part: { features: [1] } }; expect([headline(some), kindOf(some), kindOf({ ...some, part: { features: [] } })]).toEqual(['Some solids are missing', 'unchecked', 'none']);
    const step = (state: 'rebuilt' | 'held') => ({ fc: 'a', label: 'a', type: '', state });
    expect(headline({ kind: 'partial', steps: [step('held'), step('rebuilt'), step('held')] })).toBe('History for 1 of 3 steps, the rest as an exact solid');
    expect(headline({ kind: 'partial', upTo: 'Pad003', steps: [] })).toBe('History up to Pad003, the rest as an exact solid');
  });
  it('the reason in plain words, the text of the kernel in the details', () => {
    const why = (reason: string, kind: 'full' | 'partial' | 'solid' | 'none' = 'solid', labels: string[] = []) => because({ kind, reason, steps: labels.map((label) => ({ fc: label, label, type: '', state: 'held' as const })) }), text = (...a: Parameters<typeof why>) => why(...a).text;
    expect(text('x', 'full')).toBe('');
    expect(why('Loft: PartDesign::AdditiveLoft is\n not mapped yet.', 'solid', ['Loft'])).toEqual({ text: 'Loft: additive loft cannot be rebuilt yet', details: '' });
    expect(text('Pad: its sketch Sketch cannot be built (geometry: BSplineCurve (geometry 0) is not mapped; sketchGeometry: 1 profile curve(s) of BSplineCurve cannot be mapped, so the sketch cannot be built)', 'partial', ['Pad'])).toBe('Pad: its sketch Sketch cannot be built because it holds a spline');
    expect(why('its history was not rebuilt within 30 seconds')).toEqual({ text: 'Because its history was not rebuilt within 30 seconds', details: '' });
    expect(text('the file has no history for it')).toBe('The file has no history for it');
    expect(text('the file holds meshes, no solid', 'none')).toBe('The file holds meshes, no solid');
    const kernel = 'F3: the blend was built but its result fails the extent check: F3.B0 reaches (5.2000, 1.0)';
    expect(why(`Chamfer: ${kernel}`, 'partial', ['Pad', 'Chamfer'])).toEqual({ text: 'Chamfer: the CAD kernel could not make this one', details: kernel });
    expect(why('Lid: left: the volume differs by 6.4 %', 'partial', ['Lid', 'Lid: left'])).toEqual({ text: 'Lid: left: it came out different from the shape in the file', details: 'the volume differs by 6.4 %' });
    expect(text('the rebuilt history is not the stored solid: F2: it came apart')).toBe('Because it came out different from the shape in the file');
    expect(why('the solid could not be fully checked: 3 faces of it cannot be drawn', 'none').text).toBe('Some of its faces cannot be drawn');
    expect(why('Body, Scroll could not be read: face 12 could not be read: the surface (extrusion): offset curve', 'none').text).toBe('Could not be read: Body, Scroll');
    expect(why('its solid could not be read: the faces enclose no volume', 'none')).toEqual({ text: 'Its solid could not be read', details: 'its solid could not be read: the faces enclose no volume' });
    expect(text('Fillet: Edge4, Edge7 not found on the body', 'partial', ['Fillet'])).toBe('Fillet: its edges were not found again on the rebuilt part');
  });
  it('steps and types', () => {
    expect(stepNote({ fc: 'a', label: 'a', type: '', state: 'held', imported: true, why: 'x' }).text).toBe('Imported solid, without a history in the file');
    expect(typeName('PartDesign::LinearPattern')).toBe('Linear pattern');
    expect(stepNote({ fc: 'a', label: 'a', type: '', state: 'held', why: 'no.' })).toEqual({ text: 'Exact solid: no', details: '' });
    expect(stepNote({ fc: 'a', label: 'a', type: '', state: 'rebuilt' }).text).toBe('');
  });
  it('a running count', () => {
    expect(countLine(3, 0, 12, 0)).toBe('3 of 12 files done'); expect(countLine(3, 1, 12, 0)).toBe('3 of 12 files done, 1 could not be opened');
    expect(countLine(1, 0, 1, 0)).toBe('1 file opened'); expect(countLine(8, 1, 8, 0)).toBe('7 files opened, 1 could not be opened'); expect(countLine(1, 1, 1, 0)).toBe('1 file could not be opened');
    expect(countLine(2, 0, 2, 1)).toBe('2 files opened. 1 other file in there is not from FreeCAD');
  });
});
