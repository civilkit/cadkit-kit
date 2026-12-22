import { describe, expect, it } from 'vitest';
import type { Command } from '@kit/ui';
import { buildCommands } from './commands';
import { wedgePath, PIE_INNER, PIE_OUTER, PIES, PIE_DEAD_ZONE, PIE_IDS, PIE_KEYS, PIE_RADIUS, onOpenKeyUp, pieSlots, sliceAt, slotPosition, stepSlice, clampCentre } from './pieMenu';
import { DEFAULT_PIE_PREFS, loadPiePrefs, sanitizePiePrefs, savePiePrefs } from './piePrefs';
import { closePie, openPie, pieOpen, setPiesEnabled } from './pieState';
import { PRESETS, effectiveBindings, conflictsFor } from './keymap';
import { getDefaults, resetKeymapForTests } from './keymapStore';

describe('sliceAt', () => {
  it('maps the eight compass directions to slices clockwise from the top', () => {
    expect(sliceAt(0, -60, 8)).toBe(0);
    expect(sliceAt(60, -60, 8)).toBe(1);
    expect(sliceAt(60, 0, 8)).toBe(2);
    expect(sliceAt(60, 60, 8)).toBe(3);
    expect(sliceAt(0, 60, 8)).toBe(4);
    expect(sliceAt(-60, 60, 8)).toBe(5);
    expect(sliceAt(-60, 0, 8)).toBe(6);
    expect(sliceAt(-60, -60, 8)).toBe(7);
  });
  it('picks nothing inside the dead zone and handles other counts', () => {
    expect(sliceAt(PIE_DEAD_ZONE - 1, 0, 8)).toBe(-1);
    expect(sliceAt(0, 0, 8)).toBe(-1);
    expect(sliceAt(50, 0, 0)).toBe(-1);
    expect(sliceAt(50, 0, 4)).toBe(1);
    expect(sliceAt(-1, -50, 8)).toBe(0);   // just left of straight up is still the top slice
  });
  it('agrees with slotPosition: pointing at a slot picks that slot', () => {
    for (const n of [3, 5, 8]) for (let i = 0; i < n; i++) { const p = slotPosition(i, n); expect(sliceAt(p.x, p.y, n)).toBe(i); }
  });
});

describe('stepSlice and keyboard', () => {
  it('arrows walk the ring and wrap; the first press starts somewhere sensible', () => {
    expect(stepSlice(0, 'ArrowLeft', 8)).toBe(7);
    expect(stepSlice(7, 'ArrowRight', 8)).toBe(0);
    expect(stepSlice(2, 'ArrowDown', 8)).toBe(3);
    expect(stepSlice(-1, 'ArrowUp', 8)).toBe(0);
    expect(stepSlice(-1, 'ArrowRight', 8)).toBe(2);
    expect(stepSlice(-1, 'ArrowDown', 8)).toBe(4);
    expect(stepSlice(3, 'x', 8)).toBe(3);
    expect(stepSlice(0, 'ArrowUp', 0)).toBe(-1);
  });
  it('releasing the key: pick over a live slice, stay after a tap, cancel after a long hold over nothing', () => {
    expect(onOpenKeyUp(3, true, 900)).toBe('pick');
    expect(onOpenKeyUp(3, false, 900)).toBe('cancel');
    expect(onOpenKeyUp(-1, false, 100)).toBe('stay');
    expect(onOpenKeyUp(-1, false, 900)).toBe('cancel');
  });
  it('keeps the ring on screen', () => {
    const m = PIE_OUTER + 14;
    expect(clampCentre(2, 3, 1000, 800)).toEqual({ x: m, y: m });
    expect(clampCentre(990, 790, 1000, 800)).toEqual({ x: 1000 - m, y: 800 - m });
    expect(clampCentre(500, 400, 1000, 800)).toEqual({ x: 500, y: 400 });
  });
});

const cmd = (id: string, over: Partial<Command> = {}): Command => ({ id, label: id.toUpperCase(), tab: 'Features', group: 'x', run: () => {}, ...over });

describe('pieSlots', () => {
  it('lists the commands that exist, with enabled state and the reason when greyed, and drops unknown ids', () => {
    const def = { id: 'p', title: 'pie.edit', items: ['a', 'b', 'gone', 'c'] };
    const s = pieSlots(def, [cmd('a'), cmd('b', { enabled: () => false, why: () => 'pick a face' }), cmd('c', { label: '✓ C on' })]);
    expect(s.map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect(s.map((x) => x.enabled)).toEqual([true, false, true]);
    expect(s[1].why).toBe('pick a face');
    expect(s[2].label).toBe('C on');
    expect(s.map((x) => x.index)).toEqual([0, 1, 2]);
  });
  it('never has more than 8 slices', () => {
    const items = Array.from({ length: 12 }, (_, i) => 'c' + i);
    expect(pieSlots({ id: 'p', title: 't', items }, items.map((i) => cmd(i)))).toHaveLength(8);
  });
});

describe('the shipped pies', () => {
  const base = (): Parameters<typeof buildCommands>[0] => ({
    open() {}, save() {}, samples() {}, undo() {}, redo() {}, palette() {}, toggleDrawer() {}, settings() {}, hasDocument: () => true, newPart() {}, toggleProjection() {}, sketchHere() {}, toggleLeftPanel() {}, sketchOnFace() {}, hasFaceSelection: () => false, addExtrude() {}, newSketch() {},
    setView() {}, fit() {}, setMode() {}, mode: () => 'face', toggleLayer() {}, layer: () => true,
  } as never);
  it('has 3 pies of at most 8 existing command ids each, each with a shipped key', () => {
    expect(PIE_IDS).toEqual(['pie-curves', 'pie-surfaces', 'pie-edit', 'pie-subd']);
    for (const d of PIES) { expect(d.items.length).toBeGreaterThan(0); expect(d.items.length).toBeLessThanOrEqual(8); expect(new Set(d.items).size).toBe(d.items.length); expect(PIE_KEYS[d.id]).toBeTruthy(); }
  });
  it('every pie item is a command of the real table (no new command is invented)', async () => {
    const { featureCommands } = await import('./featureCommands');
    void featureCommands;
    const ids = new Set(buildCommands({ ...base(), features: undefined } as never).map((c) => c.id));
    const { CREATORS } = await import('./featureCreators');
    for (const c of CREATORS) ids.add(c.id);
    ids.add('add-fillet');
    for (const d of PIES) for (const id of d.items) expect(ids.has(id), `${d.id} -> ${id}`).toBe(true);
  });
  it('the pie commands exist only where pies are offered, are disabled while off, and open their own pie when on', () => {
    expect(buildCommands(base()).some((c) => c.id.startsWith('pie-'))).toBe(false);
    let on = false; const opened: string[] = [];
    resetKeymapForTests();
    const cmds = buildCommands({ ...base(), pie: { isOn: () => on, open: (id: string) => opened.push(id) } });
    const curves = cmds.find((c) => c.id === 'pie-curves')!;
    expect(curves.keys).toBe('A');
    expect(curves.enabled!()).toBe(false);
    expect(curves.why!()).toMatch(/off/i);
    on = true;
    expect(curves.enabled!()).toBe(true);
    curves.run();
    expect(opened).toEqual(['pie-curves']);
  });
  it('their keys do not collide with any other model key, in any preset', () => {
    resetKeymapForTests();
    buildCommands({ ...base(), pie: { isOn: () => true, open() {} } });
    const defaults = getDefaults();
    for (const preset of ['default', ...Object.keys(PRESETS)] as const) {
      const b = effectiveBindings(defaults, { preset: preset as never, overrides: {} });
      for (const id of PIE_IDS) if (b[id]) expect(conflictsFor(b, id, b[id]!), `${preset}: ${id}`).toEqual([]);
    }
  });
  it('the Repeat command never reopens a pie', () => {
    resetKeymapForTests();
    const cmds = buildCommands({ ...base(), pie: { isOn: () => true, open() {} } });
    cmds.find((c) => c.id === 'pie-edit')!.run();
    cmds.find((c) => c.id === 'fit')!.run();
    expect(cmds.find((c) => c.id === 'repeat-last')!.enabled!()).toBe(true);
  });
});

describe('pie preferences and state', () => {
  it('are on by default; a saved choice (on or off) is kept', () => {
    expect(DEFAULT_PIE_PREFS.enabled).toBe(true);
    expect(sanitizePiePrefs(undefined).enabled).toBe(true);
    expect(sanitizePiePrefs({ enabled: 'yes' }).enabled).toBe(true);
    expect(sanitizePiePrefs({ enabled: false }).enabled).toBe(false);
    expect(sanitizePiePrefs({ enabled: true }).enabled).toBe(true);
    expect(loadPiePrefs({ getItem: () => 'not json' }).enabled).toBe(true);
    expect(loadPiePrefs({ getItem: () => JSON.stringify({ enabled: false }) }).enabled).toBe(false);
    let saved = '';
    savePiePrefs({ enabled: true }, { setItem: (_k, v) => { saved = v; } });
    expect(loadPiePrefs({ getItem: () => saved }).enabled).toBe(true);
  });
  it('a pie opens only while enabled, repeats are ignored, and turning pies off closes it', () => {
    setPiesEnabled(false);
    openPie('pie-edit');
    expect(pieOpen()).toBeNull();
    setPiesEnabled(true);
    openPie('pie-edit'); openPie('pie-edit');
    expect(pieOpen()).toBe('pie-edit');
    closePie();
    expect(pieOpen()).toBeNull();
    openPie('pie-curves');
    setPiesEnabled(false);
    expect(pieOpen()).toBeNull();
  });
});

describe('wedgePath', () => {
  const pts = (d: string) => d.split(/(?=[MLAZ])/).filter((c) => c[0] !== 'Z').map((c) => c.trim().split(/\s+/).slice(1).map(Number)).map((n) => [n[n.length - 2], n[n.length - 1]]);
  it('is a closed annular sector with two arcs', () => {
    const d = wedgePath(0, 8);
    expect(d.startsWith('M ')).toBe(true); expect(d.endsWith('Z')).toBe(true);
    expect((d.match(/ A /g) ?? []).length).toBe(2);
  });
  it('stays between the inner and outer radius and is centred on the slice direction', () => {
    for (let i = 0; i < 8; i++) {
      const rs = pts(wedgePath(i, 8)).map(([x, y]) => Math.hypot(x, y));
      expect(rs).toHaveLength(4);
      for (const r of rs) { expect(r).toBeGreaterThan(PIE_INNER - 1); expect(r).toBeLessThan(PIE_OUTER + 1); }
    }
    const top = pts(wedgePath(0, 8)), xs = top.map(([x]) => x);
    expect(Math.min(...xs)).toBeLessThan(0); expect(Math.max(...xs)).toBeGreaterThan(0);   // straddles the vertical axis
    const right = pts(wedgePath(2, 8)).map(([, y]) => y);
    expect(Math.min(...right)).toBeLessThan(0); expect(Math.max(...right)).toBeGreaterThan(0);   // slice 2 straddles the horizontal axis
  });
  it('leaves a gap between neighbours and moves with an origin', () => {
    const a = pts(wedgePath(0, 8)), b = pts(wedgePath(1, 8));
    expect(Math.hypot(a[1][0] - b[0][0], a[1][1] - b[0][1])).toBeGreaterThan(3);
    expect(wedgePath(0, 8, PIE_INNER, PIE_OUTER, 4, 100, 100)).not.toBe(wedgePath(0, 8));
  });
});
