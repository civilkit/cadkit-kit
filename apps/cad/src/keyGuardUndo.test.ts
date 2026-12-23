import { describe, expect, it } from 'vitest';
import { isUndoOnControl } from './keyGuard';

const key = (tag: string, type: string, k = 'z', metaKey = true) => ({ key: k, metaKey, ctrlKey: false, target: { tagName: tag, type } as unknown as EventTarget });

describe('undo with a control focused', () => {
  it('is the app\'s on a slider or a tick box', () => { for (const type of ['range', 'checkbox']) expect(isUndoOnControl(key('INPUT', type))).toBe(true); expect(isUndoOnControl(key('INPUT', 'range', 'Z'))).toBe(true); });
  it('stays the field\'s where text is typed, and other keys stay the control\'s', () => {
    expect(isUndoOnControl(key('INPUT', 'number'))).toBe(false);
    expect(isUndoOnControl(key('INPUT', 'text'))).toBe(false);
    expect(isUndoOnControl(key('INPUT', 'range', 'ArrowLeft'))).toBe(false);
    expect(isUndoOnControl(key('INPUT', 'range', 'z', false))).toBe(false);
  });
});
