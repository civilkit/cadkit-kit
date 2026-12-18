import { describe, expect, it } from 'vitest';
import './locales/en';
import type { Command } from '@kit/ui';
import { stripItems } from './menuModel';
import { stripPlace } from './SelectionStrip';

const cmd = (id: string, extra: Partial<Command> = {}): Command => ({ id, label: id, run: () => {}, ...extra } as Command);
const ALL = ['sketch-on-face', 'add-hole', 'add-shell', 'add-fillet', 'add-chamfer', 'select-tangent', 'add-lpattern', 'add-cpattern', 'select-none'].map((id) => cmd(id));

describe('the tool strip beside a selection', () => {
  it('offers a few tools for a face, in order, with Isolate last', () => {
    const items = stripItems('face', [...ALL, cmd('isolate', { label: 'Isolate', keys: 'I' })], true);
    expect(items.map((i) => i.id)).toEqual(['sketch-on-face', 'add-hole', 'add-shell', 'add-fillet', 'add-chamfer', 'isolate']);
  });
  it('leaves out what cannot run now (no greyed buttons)', () => {
    const items = stripItems('edge', [...ALL.map((c) => c.id === 'add-chamfer' ? { ...c, enabled: () => false } : c)], true);
    expect(items.map((i) => i.id)).toEqual(['add-fillet', 'select-tangent']);
  });
  it('Isolate reads Show all while isolated', () => {
    const items = stripItems('body', [...ALL, cmd('isolate', { label: 'Isolate', pressed: () => true })], true);
    expect(items.at(-1)).toMatchObject({ id: 'isolate', label: 'Show all' });
  });
  it('nothing selected: no strip', () => {
    expect(stripItems('none', ALL, true)).toEqual([]);
  });
  it('sits just below the pick, sliding left and flipping up to stay inside the canvas', () => {
    const b = { left: 0, top: 0, right: 1000, bottom: 600 };
    expect(stripPlace(100, 100, 300, 34, b)).toEqual({ left: 76, top: 118 });
    expect(stripPlace(900, 590, 300, 34, b)).toEqual({ left: 692, top: 538 });
  });
});
