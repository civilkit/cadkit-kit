import { describe, expect, it, vi } from 'vitest';
import { motionCommands, type MotionActions } from '../motion/motionCommands';

describe('the Suspension command', () => {
  it('opens the Motion list without any mate to drive (the suspension needs none)', () => {
    const open = vi.fn();
    const no = () => false;
    const c = motionCommands({ open, hasDocument: () => true, hasDrivers: no, hasStudy: no, isPlaying: no, isAutoKey: no, toggleAutoKey() {}, findLimits() {}, newStudy() {}, keyAll() {}, togglePlay() {}, exportClip() {} } as MotionActions).find((x) => x.id === 'motion-suspension')!;
    expect(c.enabled!()).toBe(true);
    c.run();
    expect(open).toHaveBeenCalled();
  });
});
