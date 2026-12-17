import { describe, expect, it } from 'vitest';
import { diagnose, isOpenChainSketch } from './errorSummary';
import { registerCatalog } from '@kit/i18n';
import { adviceOf, reasonOf } from './diagnosticsText';
import { diagStrings } from './strings';

registerCatalog('en', diagStrings);

const L = (id: string, p1: string, p2: string) => ({ id, type: 'line', p1, p2 });
describe('isOpenChainSketch', () => {
  it('is true for one line or one chain, whatever the order of the entities', () => {
    expect(isOpenChainSketch({ entities: [L('e1', 'a', 'b')] })).toBe(true);
    expect(isOpenChainSketch({ entities: [L('e2', 'b', 'c'), L('e1', 'a', 'b'), { id: 'e3', type: 'arc', c: 'o', p1: 'c', p2: 'd' }] })).toBe(true);
    expect(isOpenChainSketch({ entities: [L('e1', 'a', 'b'), { id: 'e2', type: 'circle', c: 'o', r: 3, construction: true }] })).toBe(true);   // construction geometry does not count
  });
  it('is false for a loop, a branch, two chains, a circle or nothing', () => {
    expect(isOpenChainSketch({ entities: [L('e1', 'a', 'b'), L('e2', 'b', 'c'), L('e3', 'c', 'a')] })).toBe(false);
    expect(isOpenChainSketch({ entities: [L('e1', 'a', 'b'), L('e2', 'b', 'c'), L('e3', 'b', 'd')] })).toBe(false);
    expect(isOpenChainSketch({ entities: [L('e1', 'a', 'b'), L('e2', 'c', 'd')] })).toBe(false);
    expect(isOpenChainSketch({ entities: [{ id: 'e1', type: 'circle', c: 'o', r: 3 }] })).toBe(false);
    expect(isOpenChainSketch({ entities: [] })).toBe(false);
    expect(isOpenChainSketch(undefined)).toBe(false);
  });
});

describe('noClosedProfile on one open line', () => {
  const features = [{ id: 'F1', type: 'sketch', entities: [L('e1', 'a', 'b')] }, { id: 'F2', type: 'extrude', sketch: 'F1' }];
  it('says to use Rib or Thin wall', () => {
    const d = diagnose([{ id: 'F2', code: 'noClosedProfile' }], features);
    expect(d.roots[0].openLine).toBe(true);
    expect(reasonOf(d.roots[0])).toContain('one open line');
    expect(adviceOf(d.roots[0])).toMatch(/Rib/);
    expect(adviceOf(d.roots[0])).toMatch(/Thin wall/);
  });
  it('keeps the general text for a sketch that is not one open line', () => {
    const d = diagnose([{ id: 'F2', code: 'noClosedProfile' }], [{ id: 'F1', type: 'sketch', entities: [L('e1', 'a', 'b'), L('e2', 'b', 'c'), L('e3', 'c', 'd')].concat([L('e4', 'x', 'y')]) }, features[1]]);
    expect(d.roots[0].openLine).toBeUndefined();
    expect(adviceOf(d.roots[0])).toBe('The sketch is not a closed outline. Close the gaps, then try again.');
  });
});

describe('a reference plane that lacks an input its mode needs', () => {
  const root = (f: Record<string, unknown>, code = 'missingReference') => diagnose([{ id: 'P1', code }], [{ id: 'P1', type: 'plane', name: 'Plane 1', ...f }]).roots[0];
  const TOP = { kind: 'std', id: 'top' };
  it('names the missing axis, second plane or base instead of "a face or edge no longer exists"', () => {
    const a = root({ mode: 'angle', base: TOP, angle: 30 });
    expect(a.planeInput).toBe('axis');
    expect(reasonOf(a)).toBe('it has no axis to turn about');
    expect(adviceOf(a)).toContain('Pick the axis the plane turns about');
    expect(root({ mode: 'perpendicular', base: TOP }).planeInput).toBe('axis');
    const m = root({ mode: 'mid', base: TOP });
    expect(m.planeInput).toBe('base2');
    expect(adviceOf(m)).toContain('second plane');
    const o = root({ mode: 'offset' });
    expect(o.planeInput).toBe('base');
    expect(reasonOf(o)).toBe('it has no plane to start from');
  });
  it('keeps the old wording when every input is given (a reference that is really gone)', () => {
    const r = root({ mode: 'angle', base: TOP, axis: { kind: 'axis', axis: 'x' }, angle: 30 });
    expect(r.planeInput).toBeUndefined();
    expect(reasonOf(r)).toBe('a face or edge it uses no longer exists');
  });
  it('another feature type with a missing reference is unchanged', () => {
    const r = diagnose([{ id: 'F2', code: 'missingReference' }], [{ id: 'F2', type: 'extrude' }]).roots[0];
    expect(r.planeInput).toBeUndefined();
  });
  it('planeLineNormal says the axis lies along the base normal', () => {
    const r = root({ mode: 'perpendicular', base: TOP, axis: { kind: 'axis', axis: 'z' } }, 'planeLineNormal');
    expect(reasonOf(r)).toContain("along the base plane's normal");
    expect(adviceOf(r)).toContain('axis that lies in the base plane');
  });
});

describe('adviceOf for blendUnsupported', () => {
  const root = (params?: Record<string, unknown>) => ({ code: 'blendUnsupported', params } as never);
  it('shows the kernel hint when there is one, else the general line', () => {
    expect(adviceOf(root({ hint: 'close the profile with a short straight line or an arc' }))).toBe('Close the profile with a short straight line or an arc');
    expect(adviceOf(root())).toMatch(/Use a chamfer/);
  });
});

describe("the kernel's own words for the variable fillet refusals", () => {
  // texts from the kernel's messages table (crates/ck-model/src/messages_table.rs); the kernel sends them as `cause` and `action` of the refusal
  const CASES: Array<[string, string, string, string]> = [
    ['variableRadiusMismatch', '', 'Two edges of this variable fillet meet at a corner with different radii there.', 'Give the edges the same radius at the corner they share.'],
    ['blendUnsupported', 'variable radius', 'A variable fillet follows only straight edges between two flat faces.', 'Use a constant radius on this edge, or pick straight edges between flat faces.'],
    ['blendUnsupported', 'its two faces are parallel', 'The two faces of this edge lie in one plane, so there is no corner to fillet or chamfer.', 'Pick an edge where the two faces meet at an angle.'],
    ['blendUnsupported', 'changes too steeply', 'The radius changes too steeply between these radius points for the fillet to follow it.', 'Move the radius points further apart, or bring their radii closer together.'],
    ['blendUnsupported', 'leave the end face', "The face at the end of this edge leans so far from square that the fillet can't be run out through it here.", 'Fillet the edge before making the slanted end face, or make that face less oblique.'],
    ['blendUnsupported', 'cannot be checked independently', "The result of this variable fillet can't be checked where its edge ends or meets another, so it was not used.", 'Use a constant radius here, or fillet the edges that meet at a corner one at a time.'],
    ['blendFailed', 'did not join the body', "The fillet's shape could not be joined to the body here.", 'Let the radius change more gently, or fillet this edge before the features it meets.'],
  ];
  it.each(CASES)('%s (%s) shows the kernel cause and action', (code, detail, cause, action) => {
    const root = { code, params: { detail, cause, action } } as never;
    expect(reasonOf(root)).toBe(cause.replace(/\.$/, ''));
    expect(adviceOf(root)).toBe(action);
  });
  it('variableRadiusMismatch has a line of our own when the kernel sends no text', () => {
    const root = { code: 'variableRadiusMismatch' } as never;
    expect(reasonOf(root)).toBe('two edges of this variable fillet meet at a corner with different radii there');
    expect(adviceOf(root)).toBe('Give the edges the same radius at the corner they share.');
  });
});

import { userReason } from './userError';
describe('userReason (a raw exception as a plain clause)', () => {
  it('maps known failures, keeps plain text, and hides the rest', () => {
    expect(userReason('RangeError: Array buffer allocation failed')).toMatch(/too big for the memory/);
    expect(userReason('Unexpected end of file at 1048576')).toMatch(/damaged/);
    expect(userReason('RuntimeError: unreachable')).toMatch(/something went wrong/);
    expect(userReason('')).toBe('the file could not be read');
    expect(userReason('The file has no solids.')).toBe('the file has no solids');
    expect(userReason('at foo (bar.js:12:3) TypeError: x is not a function')).toBe('the file could not be read');
    expect(userReason(new Error('Failed to fetch'))).toMatch(/connection/);
  });
});

describe('userReason classifies the error, not the file name', () => {
  it('a part named network.step or cancel.ckpart does not read as a network failure or a cancel', async () => {
    const { userReason: ur } = await import('./userError');
    expect(ur('Unexpected token } in JSON of network.ckpart')).toMatch(/damaged/);
    expect(ur('Could not read cancel.step: Unexpected end of file')).toMatch(/damaged/);
    expect(ur('Failed to fetch')).toMatch(/connection/);
  });
});

describe('plainEnough numbers', () => {
  it('machine-style numbers keep a kernel detail out of the sentence', async () => {
    const { plainEnough } = await import('./diagnosticsText');
    expect(plainEnough('the countersink (head diameter 0.0000 mm) removes the whole part')).toBe(false);
    expect(plainEnough('the offset reverses at 3 mm')).toBe(true);
  });
});

describe('a size refusal that names the largest size (blendTooLarge with maxSize)', () => {
  it('says the number to use, in one action sentence, and names the field', async () => {
    const { adviceOf: adv, reasonOf: rea } = await import('./diagnosticsText');
    const root = { id: 'F3', label: 'chamfer', code: 'blendTooLarge', params: { maxSize: { param: 'distance', value: 4.2, unit: 'mm' } } } as never;
    expect(adv(root)).toBe('Set the distance to 4.2 mm or less.');
    expect(rea(root)).toMatch(/too large/);
    const mm = adv({ code: 'blendTooLarge', params: { maxRadius: 9.55 } } as never);
    expect(mm).toBe('Set the radius to 9.55 mm or less.');
  });
});

describe('a chamfer says distance, not radius', () => {
  it('too large: "Use a smaller distance.", and with the largest size "Set the distance to N mm or less."', async () => {
    const { composeMessage } = await import('./diagnosticsText');
    const root = (params?: Record<string, unknown>) => ({ roots: [{ id: 'F3', label: 'chamfer', code: 'blendTooLarge', params }], consequences: [], blockedBy: {} }) as never;
    expect(composeMessage(root(), 'preview').action).toBe('Use a smaller distance.');
    expect(composeMessage(root({ maxRadius: 9.55 }), 'preview').action).toBe('Set the distance to 9.55 mm or less.');
    expect(composeMessage({ roots: [{ id: 'F3', label: 'fillet', code: 'blendTooLarge' }], consequences: [], blockedBy: {} } as never, 'preview').action).toBe('Use a smaller radius.');
  });
});

describe('an extend shape on a face that is not a spline sheet', () => {
  it('is recognised from the field the kernel really sends (`what`), not only `detail`', () => {
    const root = { code: 'notImplemented', params: { what: 'extend shape other than same', message: 'extend shape other than same is not implemented yet', cause: "This option isn't available for the selected geometry.", action: 'Choose another option.' } } as never;
    expect(adviceOf(root)).toBe('Use the shape Same as the surface on this sheet.');
    expect(reasonOf(root)).toMatch(/free-form \(spline\) sheet/);
  });
  it('says what to do, from the kernel detail', () => {
    const root = { code: 'notImplemented', params: { detail: 'extend shape other than same', cause: "This option isn't available for the selected geometry.", action: 'Choose another option.' } } as never;
    expect(reasonOf(root)).toMatch(/free-form \(spline\) sheet/);
    expect(adviceOf(root)).toBe('Use the shape Same as the surface on this sheet.');
    expect(reasonOf({ code: 'notImplemented', params: { detail: 'something else', cause: "This option isn't available for the selected geometry." } } as never)).toBe("This option isn't available for the selected geometry");
  });
});

import { featureStatuses } from './build';
describe('a failed feature in the tree says what happened as well as what to do', () => {
  const run = (id: string, params: Record<string, unknown>, hint: string) => {
    const errors = [[id, { code: 'extendFolds', params }]] as const;
    const diag = diagnose([{ id, code: 'extendFolds', params }], [{ id }] as never);
    return featureStatuses([{ id }], errors, [{ feature: id, code: 'extendFolds', hint }] as never, diag)[0];
  };
  it('puts the kernel cause in front of the hint, so two refusals with one hint read apart', () => {
    const a = run('R5', { cause: 'The extension would come back onto the surface, or within a small distance of it, away from the edge.', action: 'Shorten the extension.' }, 'extension folds the surface: shorten the extension');
    const b = run('R6', { cause: 'The surface can\'t be continued this far in its own shape.', action: 'Shorten the extension.' }, 'extension folds the surface: shorten the extension');
    expect(a.hint).toBe('The extension would come back onto the surface, or within a small distance of it, away from the edge. Extension folds the surface: shorten the extension');
    expect(b.hint).toMatch(/^The surface can't be continued this far in its own shape\. /);
    expect(a.hint).not.toBe(b.hint);
  });
  it('leaves the hint alone without a kernel cause or when it already says it', () => {
    expect(run('R5', {}, 'shorten the extension').hint).toBe('shorten the extension');
    expect(run('R5', { cause: 'Shorten', action: 'x' }, 'Shorten the extension').hint).toBe('Shorten the extension');
  });
});

describe('the Freeform refusals', () => {
  it.each([['rebuildTooFine', /too fine/, /fewer spans/], ['rebuildPeriodicFace', /right round its surface/, /Pick a face/], ['rebuildFailed', /rebuilt as a net/, /more spans or a higher degree/]])('%s has its own reason and advice', (code, reason, advice) => {
    const root = { code, params: {} } as never;
    expect(reasonOf(root)).toMatch(reason as RegExp);
    expect(adviceOf(root)).toMatch(advice as RegExp);
  });
});
