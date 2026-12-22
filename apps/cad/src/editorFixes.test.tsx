import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/preact';
import { autoCutFlip, cutProblem, defaultShellThickness, editorFixes, maxSizeFix, suggestedThickness } from './editorFixes';
import { shellOps } from './featureCommands';
import { DiagnosticsCard } from './DiagnosticsCard';
import { diagnose } from './errorSummary';
import { adviceOf, maxSizeOf } from './diagnosticsText';
import { autoSizeFix } from './editorFixes';
import './i18n';

afterEach(cleanup);

describe('the largest size of one row of a list (a shell\'s own wall)', () => {
  const eff = { thickness: 1, faceThickness: [{ face: 'F2.S.e1', thickness: 4 }, { face: 'F2.S.e2', thickness: 5 }] };
  it('writes the whole list back with that row\'s number changed', () => {
    const fix = maxSizeFix({ param: 'faceThickness[1].thickness', value: 3.2, unit: 'mm' }, eff)!;
    expect(fix.path).toBe('faceThickness');
    expect(fix.value).toEqual([{ face: 'F2.S.e1', thickness: 4 }, { face: 'F2.S.e2', thickness: 3.2 }]);
    expect(eff.faceThickness[1].thickness).toBe(5);   // the draft's own list is not changed in place
  });
  it('offers nothing for a row that is not there or already has the number', () => {
    expect(maxSizeFix({ param: 'faceThickness[4].thickness', value: 3, unit: 'mm' }, eff)).toBeNull();
    expect(maxSizeFix({ param: 'faceThickness[0].thickness', value: 4, unit: 'mm' }, eff)).toBeNull();
  });
});

describe('default shell wall', () => {
  it('1.0 mm or 2% of the smallest bounding-box side, whichever is larger, to 0.1', () => {
    expect(defaultShellThickness({ min: [0, 0, 0], max: [40, 30, 20] })).toBe(1);        // 2% of 20 = 0.4
    expect(defaultShellThickness({ min: [0, 0, 0], max: [400, 300, 200] })).toBe(4);     // 2% of 200
    expect(defaultShellThickness({ min: [0, 0, 0], max: [123, 80, 77] })).toBe(1.5);     // 1.54 -> 1.5
    expect(defaultShellThickness({ min: [0, 0, 0], max: [100, 100, 0] })).toBe(2);       // a flat box: the real sides
    expect(defaultShellThickness(null)).toBe(1);
  });
  it('the Shell tool starts from it', () => {
    const ctx = { doc: { features: [] }, selection: ['F2.C1'], mode: 'face', box: { min: [0, 0, 0], max: [400, 300, 200] }, edges: [] };
    const ops = shellOps(ctx as never)!;
    expect((ops[0] as unknown as { feature: { thickness: number } }).feature.thickness).toBe(4);
  });
});

describe('suggested thickness', () => {
  it('rounds down to 0.1 under the kernel maximum', () => {
    expect(suggestedThickness(0.87)).toBe(0.8);
    expect(suggestedThickness(0.8)).toBe(0.7);
    expect(suggestedThickness(0.07)).toBe(0.06);
    expect(suggestedThickness(0)).toBeNull();
    expect(suggestedThickness(undefined)).toBeNull();
  });
});

describe('editor fixes', () => {
  it('a shell refusal that carries maxThickness offers Use suggested thickness', () => {
    const r = editorFixes({ code: 'shellTooThick', params: { maxThickness: 0.87 } }, { type: 'shell', thickness: 1 });
    expect(r.fixes).toEqual([{ key: 'thickness', label: 'Use suggested thickness (0.8 mm)', path: 'thickness', value: 0.8 }]);
    expect(editorFixes({ code: 'shellTooThick', params: { detail: 'an edge reverses' } }, { type: 'shell' }).fixes).toEqual([]);
  });
  it('a cut that misses the body offers Flip with the plain question; flipping again flips back', () => {
    const r = editorFixes({ code: 'cutNoEffect' }, { type: 'extrude', op: 'cut' });
    expect(r.message).toBe('The cut does not touch the body in this direction. Flip?');
    expect(r.fixes).toEqual([{ key: 'flip', label: 'Flip direction', path: 'flip', value: true }]);
    expect(editorFixes({ code: 'cutNoEffect' }, { type: 'extrude', op: 'cut', flip: true }).fixes[0].value).toBe(false);
    expect(editorFixes({ code: 'cutNoEffect' }, { type: 'extrude', op: 'cut' }, { flip: true }).fixes[0].value).toBe(false);
    expect(editorFixes({ code: 'cutNoEffect' }, { type: 'extrude', op: 'add' }).fixes).toEqual([]);
  });
  it('an intersect that shares no volume with the body (or finds no body) offers the same Flip, with its own sentence', () => {
    for (const code of ['intersectNoOverlap', 'nothingToCut', 'cutNoEffect']) {
      const r = editorFixes({ code }, { type: 'extrude', op: 'intersect' });
      expect(r.message).toBe('The intersect does not reach the body in this direction. Flip?');
      expect(r.fixes).toEqual([{ key: 'flip', label: 'Flip direction', path: 'flip', value: true }]);
    }
    expect(editorFixes({ code: 'intersectNoOverlap' }, { type: 'extrude', op: 'intersect', flip: true }).fixes[0].value).toBe(false);
    expect(editorFixes({ code: 'intersectNoOverlap' }, { type: 'extrude', op: 'add' }).fixes).toEqual([]);
  });
  it('the card carries a button per fix', () => {
    const d = diagnose([{ id: 'F5', code: 'cutNoEffect' }], [{ id: 'F5', type: 'extrude' }]);
    const run = vi.fn();
    const { container } = render(<DiagnosticsCard diagnosis={d} variant="editor" onSelect={() => {}} message="The cut does not touch the body in this direction. Flip?" fixes={[{ key: 'flip', label: 'Flip direction', run }]} />);
    expect(container.querySelector('.diag-advice')).toBeNull();   // the sentence lives in the alert popover now; the card carries the button
    fireEvent.click(container.querySelector('[data-fix="flip"]')!);
    expect(run).toHaveBeenCalled();
  });
});

describe('auto cut direction (intersect included)', () => {
  it('an intersect that finds no overlap tries the other direction like a cut', async () => {
    const probe = (results: boolean[]) => async (flip: boolean) => ({ ok: results[flip ? 1 : 0], codes: results[flip ? 1 : 0] ? [] : ['intersectNoOverlap'] });
    expect(await autoCutFlip(false, probe([false, true]))).toEqual({ flip: true, ok: true });
    expect(await autoCutFlip(false, probe([false, false]))).toEqual({ flip: false, ok: false });
  });
});

describe('auto cut direction', () => {
  const probeOf = (works: boolean[]) => vi.fn(async (flip: boolean) => (works[flip ? 1 : 0] ? { ok: true, codes: [] } : { ok: false, codes: ['cutNoEffect'] }));
  it('keeps the first side when it cuts, tries the other when it does not', async () => {
    const a = probeOf([true, true]);
    expect(await autoCutFlip(false, a)).toEqual({ flip: false, ok: true });
    expect(a).toHaveBeenCalledTimes(1);
    expect(await autoCutFlip(false, probeOf([false, true]))).toEqual({ flip: true, ok: true });
    expect(await autoCutFlip(true, probeOf([true, false]))).toEqual({ flip: false, ok: true });
  });
  it('neither side touches the body: not ok, the first side stays (the editor opens with the Flip question)', async () => {
    expect(await autoCutFlip(true, probeOf([false, false]))).toEqual({ flip: true, ok: false });
  });
  it('another kind of failure is not a direction problem', async () => {
    const p = vi.fn(async () => ({ ok: false, codes: ['noClosedProfile'] }));
    expect(await autoCutFlip(false, p)).toEqual({ flip: false, ok: false });
    expect(p).toHaveBeenCalledTimes(1);
  });
});

describe('cutProblem', () => {
  const cut = { type: 'extrude', op: 'cut' };
  it('names a cut with no body, and a cut that misses the body', () => {
    expect(cutProblem(cut, [{ code: 'nothingToCut' }])).toBe('nothing');
    expect(cutProblem(cut, [{ code: 'cutNoEffect' }])).toBe('miss');
  });
  it('is silent for an add, other errors, and no error', () => {
    expect(cutProblem({ type: 'extrude', op: 'add' }, [{ code: 'nothingToCut' }])).toBeNull();
    expect(cutProblem(cut, [{ code: 'noClosedProfile' }])).toBeNull();
    expect(cutProblem(cut, null)).toBeNull();
    expect(cutProblem(null, [{ code: 'nothingToCut' }])).toBeNull();
  });
});

describe('the largest size that builds (kernel maxSize)', () => {
  const max = (param: string, value: number, unit = 'mm') => ({ maxSize: { param, value, unit } });
  it('reads a well-formed maxSize only', () => {
    expect(maxSizeOf(max('thickness', 9.96))).toEqual({ param: 'thickness', value: 9.96, unit: 'mm' });
    expect(maxSizeOf({ maxSize: { param: 'thickness', value: '9.96', unit: 'mm' } })).toBeNull();
    expect(maxSizeOf({ maxSize: { param: '', value: 1, unit: 'mm' } })).toBeNull();
    expect(maxSizeOf({ maxSize: { param: 'radius', value: Number.NaN, unit: 'mm' } })).toBeNull();
    expect(maxSizeOf({ maxThickness: 2 })).toBeNull();
    expect(maxSizeOf(undefined)).toBeNull();
  });
  it('the refusal message says it', () => {
    const d = diagnose([{ id: 'F3', code: 'shellTooThick', params: max('thickness', 9.96) }], [{ id: 'F3', type: 'shell' }]);
    expect(adviceOf(d.roots[0])).toMatch(/^Set the thickness to 9\.96 mm or less\./);
    const a = diagnose([{ id: 'F3', code: 'draftTooLarge', params: max('angle', 44.5, 'deg') }], [{ id: 'F3', type: 'draft' }]);
    expect(adviceOf(a.roots[0])).toMatch(/^Set the [a-z ]+ to 44\.5° or less\./);
    const plain = diagnose([{ id: 'F3', code: 'shellTooThick' }], [{ id: 'F3', type: 'shell' }]);
    expect(adviceOf(plain.roots[0])).not.toMatch(/largest/);
  });
  it('offers Use the largest size for the refused field, for any feature', () => {
    expect(editorFixes({ code: 'shellTooThick', params: { ...max('thickness', 9.96), maxThickness: 9.5 } }, { type: 'shell', thickness: 12 }).fixes)
      .toEqual([{ key: 'maxSize', label: 'Use the largest size (9.96 mm)', path: 'thickness', value: 9.96 }]);
    expect(editorFixes({ code: 'moveFaceFailed', params: max('distance', -9.93) }, { type: 'moveFace', distance: -12 }).fixes[0])
      .toMatchObject({ path: 'distance', value: -9.93, label: 'Use the largest size (-9.93 mm)' });
    expect(editorFixes({ code: 'draftTooLarge', params: max('draft', 26.4, 'deg') }, { type: 'extrude', op: 'add', draft: 40 }).fixes[0])
      .toMatchObject({ path: 'draft', value: 26.4, label: 'Use the largest size (26.4°)' });
  });
  it('a nested field patches its parent object', () => {
    const r = editorFixes({ code: 'thinTooThick', params: max('thin.thickness', 9.6) }, { type: 'extrude', thin: { thickness: 15, side: 'inside' } });
    expect(r.fixes).toEqual([{ key: 'maxSize', label: 'Use the largest size (9.6 mm)', path: 'thin', value: { thickness: 9.6, side: 'inside' } }]);
  });
  it('fillet and chamfer: offered when the kernel gives maxSize, nothing changes without it', () => {
    expect(editorFixes({ code: 'blendOverflow', params: { detail: 'F3.B0: spring leaves its face away from its edges' } }, { type: 'fillet', radius: 30 })).toEqual({ fixes: [] });
    expect(editorFixes({ code: 'blendOverflow', params: max('radius', 4.98) }, { type: 'fillet', radius: 30 }).fixes[0]).toMatchObject({ path: 'radius', value: 4.98 });
    expect(editorFixes({ code: 'blendTooLarge', params: max('distance', 3.2) }, { type: 'chamfer', distance: 6 }).fixes[0]).toMatchObject({ path: 'distance', value: 3.2 });
    // a field the dialog does not hold as one number (a variable fillet's radii pair) is not overwritten
    expect(editorFixes({ code: 'blendTooLarge', params: max('radii', 4) }, { type: 'fillet', filletType: 'variable', radii: [1, 9] })).toEqual({ fixes: [] });
  });
  it('not when the refusal is another feature broken by this edit', () => {
    expect(editorFixes({ id: 'F9', code: 'shellTooThick', params: max('thickness', 2) }, { id: 'F2', type: 'extrude', depth: 30 }).fixes).toEqual([]);
    expect(editorFixes({ id: 'F9', code: 'shellTooThick', params: max('thickness', 2) }, { id: 'F9', type: 'shell', thickness: 5 }).fixes[0]).toMatchObject({ value: 2 });
  });
  it('no fix when the field already holds that size', () => {
    expect(editorFixes({ code: 'shellTooThick', params: max('thickness', 2) }, { type: 'shell', thickness: 2 })).toEqual({ fixes: [] });
  });
  it('the card button sets the value', () => {
    const d = diagnose([{ id: 'F3', code: 'shellTooThick', params: max('thickness', 9.96) }], [{ id: 'F3', type: 'shell' }]);
    const run = vi.fn();
    const { container } = render(<DiagnosticsCard diagnosis={d} variant="editor" onSelect={() => {}} fixes={[{ key: 'maxSize', label: 'Use the largest size (9.96 mm)', run }]} />);
    expect(adviceOf(d.roots[0])).toMatch(/Set the thickness to 9\.96 mm or less/);   // said in the alert popover
    fireEvent.click(container.querySelector('[data-fix="maxSize"]')!);
    expect(run).toHaveBeenCalled();
  });
});

describe('a chamfer too large offers its own field', () => {
  it('the kernel names the largest blend size as a radius; the button sets the chamfer\'s distance', () => {
    const r = editorFixes({ id: 'F3', code: 'blendTooLarge', params: { maxRadius: 4.2 } }, { id: 'F3', type: 'chamfer', distance: 9 });
    expect(r.fixes).toHaveLength(1);
    expect(r.fixes[0]).toMatchObject({ key: 'maxSize', path: 'distance', value: 4.2 });
    expect(r.fixes[0].label).toMatch(/4\.2 mm/);
  });

  describe('autoSizeFix: a new round whose starting size is too big takes the largest size', () => {
    const root = { code: 'blendTooLarge', params: { maxSize: { param: 'radius', value: 0.97, unit: 'mm' } } };
    it('for a new fillet or chamfer the user has not touched', () => {
      expect(autoSizeFix(root, { type: 'fillet', radius: 10 }, {}, true)).toMatchObject({ key: 'maxSize', path: 'radius', value: 0.97 });
      expect(autoSizeFix(root, { type: 'chamfer', distance: 10 }, {}, true)).toMatchObject({ path: 'distance', value: 0.97 });
    });
    it('not for an existing feature, one the user has edited, another feature, or a refusal with no largest size', () => {
      expect(autoSizeFix(root, { type: 'fillet', radius: 10 }, {}, false)).toBeNull();
      expect(autoSizeFix(root, { type: 'fillet', radius: 10 }, { radius: 5 }, true)).toBeNull();
      expect(autoSizeFix(root, { type: 'shell', thickness: 10 }, {}, true)).toBeNull();
      expect(autoSizeFix({ code: 'blendFailed', params: {} }, { type: 'fillet', radius: 10 }, {}, true)).toBeNull();
      expect(autoSizeFix(null, { type: 'fillet', radius: 10 }, {}, true)).toBeNull();
    });
    it('not when the size already is the largest', () => {
      expect(autoSizeFix(root, { type: 'fillet', radius: 0.97 }, {}, true)).toBeNull();
    });
  });
});
