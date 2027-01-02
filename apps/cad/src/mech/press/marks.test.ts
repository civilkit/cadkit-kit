import { describe, it, expect } from 'vitest';
import { pressMarks, shownAt } from './marks';
import type { Joints, Press, PressPoint } from './model';
import type { Mark } from '../../fea/feaMarks';

const label = (m: Mark | undefined) => (m && 'label' in m ? m.label : undefined);

const joints: Joints = {
  bodies: [{ name: 'F2', components: ['F2'], origin: [0, 0, 500] }],
  joints: [{ type: 'hinge', a: 0, b: null, at: [0, 0, 500], axis: [0, 1, 0], mate: 'F3' }],
  unmapped: [],
};
const press: Press = { joint: 'F3', from: -12, to: 12, weight: { component: 'F2', at: [-340, 0, 545], kg: 80 }, handle: { component: 'F2', at: [605, 0, 660] } };
const points: PressPoint[] = [{ x: -12, effort: 1, handle: -405 }, { x: 0, effort: 1, handle: -426.2 }, { x: 12, effort: 1, handle: -428 }];
const names = { F3: 'Pivot' };

describe('what the effort curve draws on the assembly', () => {
  it('the joint by its name, the weight pushing down, and the force at the handle', () => {
    const m = pressMarks(joints, press, points, null, null, 'z', names);
    expect(m.map((x) => [x.kind, label(x)])).toEqual([['peak', 'Pivot'], ['load', '80 kg'], ['peak', 'Handle 426 N']]);
    expect(m[1]).toMatchObject({ at: [-340, 0, 545], dir: [0, 0, -1], push: true });
  });
  it('follows the parts when they are posed, the force being the one at that position', () => {
    // the body moved 10 up
    const frame = [{ pos: [0, 0, 510], rot: [1, 0, 0, 0] }];
    const m = pressMarks(joints, press, points, frame, 12, 'z', names);
    expect(m[1]!.at[2]).toBeCloseTo(555);
    expect(m[2]!.at[2]).toBeCloseTo(670);
    expect(label(m[2])).toBe('Handle 428 N');
    expect(m[0]!.at).toEqual([0, 0, 500]);
  });
  it('without a handle or a solved curve only what is known is drawn', () => {
    const m = pressMarks(joints, { ...press, handle: undefined }, [], null, null, 'y', names);
    expect(m.map(label)).toEqual(['Pivot', '80 kg']);
    expect(m[1]).toMatchObject({ dir: [0, -1, 0] });
  });
  it('the parts as modelled are at joint value 0, or the nearest end of a range that does not hold it', () => {
    expect(shownAt(null, -12, 12)).toBe(0);
    expect(shownAt(null, 10, 40)).toBe(10);
    expect(shownAt(4, -12, 12)).toBe(4);
  });
  it('shows which way the handle is pushed where the curve knows it', () => {
    const m = pressMarks(joints, press, [{ x: 0, effort: 1, handle: -426, dir: [0, 0, -1] }], null, null, 'z', names);
    expect(m[2]).toMatchObject({ kind: 'load', dir: [0, 0, -1], label: 'Handle 426 N' });
  });
  it('at a dead centre says there is no limit, not the force next to it', () => {
    const m = pressMarks(joints, press, [{ x: 0, effort: 1, dead: true }, { x: 12, effort: 1, handle: -1050, dir: [0, 0, -1] }], null, null, 'z', names);
    expect(m[2]).toMatchObject({ kind: 'peak', label: 'Handle: no limit' });
  });
});
