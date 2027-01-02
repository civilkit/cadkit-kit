import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { HandleLayer } from './handleLayer';
import type { HandleDragSink, HandleSpec } from './handles';

// A camera 100 units in front of the origin on a 800 x 600 canvas: 1 world unit is about 7.25 px there, so a 70 px arrow
// along x ends at x = 70 / 7.25 on screen pixel (400 + 70, 300).
function setup(specs: HandleSpec[]) {
  const dom = document.createElement('canvas');
  dom.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600, x: 0, y: 0, toJSON() {} }) as DOMRect;
  (dom as unknown as { setPointerCapture(): void }).setPointerCapture = () => {};
  (dom as unknown as { releasePointerCapture(): void }).releasePointerCapture = () => {};
  const host = document.createElement('div');
  host.appendChild(dom);
  document.body.appendChild(host);
  const camera = new THREE.PerspectiveCamera(45, 800 / 600, 0.1, 1000);
  camera.position.set(0, 0, 100);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  const inval = vi.fn();
  const layer = new HandleLayer(dom, host, camera, inval);
  const sink: HandleDragSink = { onStart: vi.fn(), onDrag: vi.fn(), onCommit: vi.fn(), onCancel: vi.fn() };
  layer.set(specs, sink);
  const later = vi.fn();
  dom.addEventListener('pointerdown', later);   // stands in for the orbit controls / selection, registered after the layer
  const ev = (type: string, x: number, y: number, init: MouseEventInit = {}) => dom.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true, ...init }));
  const key = (k: string, init: KeyboardEventInit = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }));
  return { layer, dom, sink, later, ev, key, camera, dispose: () => { layer.dispose(); host.remove(); } };
}

const arrow: HandleSpec = { id: 'a', kind: 'arrow', origin: [0, 0, 0], axis: [1, 0, 0], sizePx: 70, base: 10, scale: 2 };
const dotAt0: HandleSpec = { id: 'd', kind: 'cube', look: 'diamond', drag: 'plane', origin: [0, 0, 0], axis: [0, 0, 1], sizePx: 4.5, hitPx: 14 };

describe('HandleLayer hover and click', () => {
  it('says whether the pointer is on a handle, until it leaves the handle or the canvas', () => {
    const t = setup([dotAt0]);
    expect(t.layer.hovered).toBe(false);
    t.ev('pointermove', 408, 300);
    expect(t.layer.hovered).toBe(true);
    t.ev('pointermove', 600, 100);
    expect(t.layer.hovered).toBe(false);
    t.ev('pointermove', 408, 300);
    t.ev('pointerleave', 408, 300);
    expect([t.layer.hovered, t.dom.style.cursor]).toEqual([false, '']);
    t.dispose();
  });
  it('a rebuild of the same handles keeps the hover and the cursor (no flicker while a tool redraws on every pointer move)', () => {
    const t = setup([dotAt0]);
    t.ev('pointermove', 408, 300);
    expect(t.dom.style.cursor).not.toBe('');
    for (let i = 0; i < 5; i++) { t.layer.set([{ ...dotAt0 }], t.sink); t.ev('pointermove', 408 + (i % 2), 300); expect(t.dom.style.cursor).not.toBe(''); expect((t.layer as unknown as { hover: string | null }).hover).toBe('d'); }
    t.layer.set([{ ...dotAt0, id: 'other' }], t.sink);    // the hovered handle is gone: hover and cursor clear
    expect((t.layer as unknown as { hover: string | null }).hover).toBeNull();
    expect(t.dom.style.cursor).toBe('');
    t.dispose();
  });

  it('picks within hitPx (at least 12 px) of the centre and not beyond', () => {
    const t = setup([dotAt0]);
    t.ev('pointerdown', 400 + 13, 300);
    expect(t.sink.onStart).toHaveBeenCalledWith('d');
    t.ev('pointerup', 413, 300);
    (t.sink.onStart as ReturnType<typeof vi.fn>).mockClear();
    t.ev('pointerdown', 400 + 16, 300);
    expect(t.sink.onStart).not.toHaveBeenCalled();
    t.dispose();
  });

  it('a press and release without a drag calls onClick (not onCancel); a drag still commits', () => {
    const t = setup([dotAt0]);
    const onClick = vi.fn();
    t.layer.set([dotAt0], { ...t.sink, onClick });
    t.ev('pointerdown', 401, 300);
    t.ev('pointerup', 401, 300);
    expect(onClick).toHaveBeenCalledWith('d', expect.objectContaining({ shift: false }));
    expect(t.sink.onCancel).not.toHaveBeenCalled();
    t.ev('pointerdown', 401, 300);
    t.ev('pointermove', 430, 300);
    t.ev('pointerup', 430, 300);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(t.sink.onCommit).toHaveBeenCalledTimes(1);
    t.dispose();
  });
});

const pxPerUnit = 600 / (2 * 100 * Math.tan((45 * Math.PI) / 360));

describe('HandleLayer interaction', () => {
  it('a press on a handle is stopped before the orbit controls; a press elsewhere is not', () => {
    const t = setup([arrow]);
    t.ev('pointerdown', 700, 100);
    expect(t.later).toHaveBeenCalledTimes(1);
    expect(t.sink.onStart).not.toHaveBeenCalled();
    t.ev('pointerdown', 435, 300);
    expect(t.later).toHaveBeenCalledTimes(1);          // not called again: stopped
    expect(t.sink.onStart).toHaveBeenCalledWith('a');
    t.ev('pointerup', 435, 300);
    t.dispose();
  });

  it('dragging reports base + scale * distance along the axis; release commits', () => {
    const t = setup([arrow]);
    t.ev('pointerdown', 435, 300);
    t.ev('pointermove', 465, 300);
    const [id, q, vec] = (t.sink.onDrag as ReturnType<typeof vi.fn>).mock.calls.at(-1)!;
    expect(id).toBe('a');
    expect(q).toBeCloseTo(10 + 2 * (30 / pxPerUnit), 3);
    expect(vec[0]).toBeCloseTo(30 / pxPerUnit, 3);
    t.ev('pointerup', 465, 300);
    expect(t.sink.onCommit).toHaveBeenCalledTimes(1);
    expect(t.sink.onCancel).not.toHaveBeenCalled();
    t.dispose();
  });

  it('Shift is a tenth, Ctrl snaps to whole millimetres', () => {
    const t = setup([{ ...arrow, base: 0, scale: 1 }]);
    t.ev('pointerdown', 435, 300);
    t.ev('pointermove', 495, 300, { shiftKey: true });
    expect((t.sink.onDrag as ReturnType<typeof vi.fn>).mock.calls.at(-1)![1]).toBeCloseTo((60 / pxPerUnit) * 0.1, 3);
    t.ev('pointermove', 495, 300, { ctrlKey: true });
    expect((t.sink.onDrag as ReturnType<typeof vi.fn>).mock.calls.at(-1)![1]).toBe(Math.round(60 / pxPerUnit));
    t.ev('pointerup', 495, 300);
    t.dispose();
  });

  it('Esc cancels and a click without a drag does nothing', () => {
    const t = setup([arrow]);
    t.ev('pointerdown', 435, 300);
    t.ev('pointermove', 470, 300);
    t.key('Escape');
    expect(t.sink.onCancel).toHaveBeenCalledTimes(1);
    expect(t.sink.onCommit).not.toHaveBeenCalled();
    t.ev('pointerup', 470, 300);                           // after the cancel: ignored
    expect(t.sink.onCommit).not.toHaveBeenCalled();
    t.ev('pointerdown', 435, 300);
    t.ev('pointerup', 435, 300);
    expect(t.sink.onCancel).toHaveBeenCalledTimes(2);      // a plain click is a cancel
    t.dispose();
  });

  it('typed digits override the drag and Enter commits the typed quantity', () => {
    const t = setup([arrow]);
    t.ev('pointerdown', 435, 300);
    t.ev('pointermove', 470, 300);
    for (const k of ['2', '5', '.', '5']) t.key(k);
    expect((t.sink.onDrag as ReturnType<typeof vi.fn>).mock.calls.at(-1)![1]).toBe(25.5);
    t.ev('pointermove', 480, 300);                          // the pointer no longer matters
    expect((t.sink.onDrag as ReturnType<typeof vi.fn>).mock.calls.at(-1)![1]).toBe(25.5);
    t.key('Enter');
    expect(t.sink.onCommit).toHaveBeenCalledWith('a', 25.5, expect.any(Array), expect.anything());
    t.dispose();
  });

  it('hovering a handle changes the cursor; hiding the handles stops capturing', () => {
    const t = setup([arrow]);
    t.ev('pointermove', 435, 300);
    expect(t.dom.style.cursor).toBe('pointer');
    t.ev('pointermove', 700, 100);
    expect(t.dom.style.cursor).toBe('');
    t.layer.set(null, null);
    t.ev('pointerdown', 435, 300);
    expect(t.later).toHaveBeenCalledTimes(1);
    expect(t.sink.onStart).not.toHaveBeenCalled();
    t.dispose();
  });

  it('keys are left alone when no handle is dragged', () => {
    const t = setup([arrow]);
    const seen = vi.fn();
    window.addEventListener('keydown', seen);
    t.key('5');
    expect(seen).toHaveBeenCalled();
    window.removeEventListener('keydown', seen);
    t.dispose();
  });

  it('a ring reports degrees', () => {
    const ring: HandleSpec = { id: 'r', kind: 'ring', origin: [0, 0, 0], axis: [0, 0, 1], sizePx: 64, unit: 'deg' };
    const t = setup([ring]);
    t.ev('pointerdown', 400 + 64, 300);
    t.ev('pointermove', 400, 300 - 64);                     // a quarter turn counter-clockwise on screen
    expect((t.sink.onDrag as ReturnType<typeof vi.fn>).mock.calls.at(-1)![1]).toBeCloseTo(90, 0);
    t.ev('pointerup', 400, 236);
    t.dispose();
  });
});

describe('HandleLayer move pad and shape surface', () => {
  const pad: HandleSpec = { id: 'move', kind: 'pad', origin: [0, 0, 0], axis: [0, 0, 1], u: [1, 0, 0], drag: 'plane', reportMods: true, sizePx: 17 };

  it('the pad drags in its plane and reports the raw move with the modifier keys', () => {
    const t = setup([pad]);
    t.ev('pointerdown', 400, 300);
    t.ev('pointermove', 400 + 2 * pxPerUnit, 300 - pxPerUnit, { shiftKey: true, altKey: true });
    const [id, , vec, mods] = (t.sink.onDrag as ReturnType<typeof vi.fn>).mock.calls.at(-1)!;
    expect(id).toBe('move');
    expect(vec[0]).toBeCloseTo(2, 2); expect(vec[1]).toBeCloseTo(1, 2);          // raw: Shift does not slow or lock it here
    expect(mods).toEqual({ shift: true, ctrl: false, alt: true });
    t.key('Escape');
    expect(t.sink.onCancel).toHaveBeenCalledWith('move');
    t.dispose();
  });

  it('pressing on the shape surface moves it after a small threshold; a plain click is handed back to select', () => {
    const t = setup([pad]);
    const click = vi.fn();
    t.layer.set([pad], t.sink, { hit: (x) => (x > 600 ? [0, 0, 0] : null), click });
    t.ev('pointerdown', 700, 300);
    expect(t.later).toHaveBeenCalledTimes(0);                // the press is ours (no orbit)
    t.ev('pointermove', 702, 300);
    expect(t.sink.onStart).not.toHaveBeenCalled();           // under the threshold
    t.ev('pointerup', 702, 300);
    expect(click).toHaveBeenCalledTimes(1);
    expect(t.sink.onStart).not.toHaveBeenCalled();
    t.ev('pointerdown', 700, 300);
    t.ev('pointermove', 740, 300);
    expect(t.sink.onStart).toHaveBeenCalledWith('move');
    const vec = (t.sink.onDrag as ReturnType<typeof vi.fn>).mock.calls.at(-1)![2];
    expect(vec[0]).toBeCloseTo(40 / pxPerUnit, 2);           // measured from where the press began, no jump
    t.ev('pointerup', 740, 300);
    expect(t.sink.onCommit).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    t.ev('pointerdown', 100, 300);                           // off the shape: not ours, orbit gets it
    expect(t.later).toHaveBeenCalledTimes(1);
    t.dispose();
  });

  it('a double click on the pad is reported; a handle too small on screen is hidden and not hit', () => {
    const t = setup([pad]);
    const act = vi.fn();
    t.layer.set([pad], { ...t.sink, onActivate: act });
    t.ev('dblclick', 400, 300);
    expect(act).toHaveBeenCalledWith('move');
    const small: HandleSpec = { id: 'c', kind: 'cube', origin: [0, 0, 0], axis: [0, 0, 1], drag: 'plane', sizePx: 6, spanWorld: 1, showMinPx: 60 };
    t.layer.set([small], t.sink);
    t.ev('pointerdown', 400, 300);
    expect(t.sink.onStart).not.toHaveBeenCalled();           // 1 mm is ~7 px here: hidden
    const big = { ...small, spanWorld: 20 };
    t.layer.set([big], t.sink);
    t.ev('pointerdown', 400, 300);
    expect(t.sink.onStart).toHaveBeenCalledWith('c');
    t.dispose();
  });
  it('a typed label value commits when the box loses focus (no Enter on a phone keyboard) and Escape still cancels', () => {
    const label: HandleSpec = { id: 'l', kind: 'label', origin: [0, 0, 0], axis: [1, 0, 0], sizePx: 0, forId: 'a', text: '70 mm' };
    const t = setup([arrow, label]);
    const open = () => { (document.querySelector('.vp-size-label') as HTMLElement).click(); return document.querySelector('.vp-size-label input') as HTMLInputElement; };
    let input = open();
    input.value = '90';
    input.dispatchEvent(new FocusEvent('blur'));
    expect(t.sink.onCommit).toHaveBeenCalledWith('a', 90, [0, 0, 0]);
    input = open();
    input.value = '55';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(t.sink.onCommit).toHaveBeenCalledTimes(1);
    t.dispose();
  });
  it('a typed label value commits from whichever event the phone keyboard sends, once, and Escape (key or code) cancels', () => {
    const label: HandleSpec = { id: 'l', kind: 'label', origin: [0, 0, 0], axis: [1, 0, 0], sizePx: 0, forId: 'a', text: '70 mm' };
    const t = setup([arrow, label]);
    const open = (v: string) => { (document.querySelector('.vp-size-label') as HTMLElement).click(); const i = document.querySelector('.vp-size-label input') as HTMLInputElement; i.value = v; return i; };
    const key = (i: HTMLInputElement, type: 'keydown' | 'keyup', init: KeyboardEventInit & { keyCode?: number }) => { const e = new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init }); if (init.keyCode) Object.defineProperty(e, 'keyCode', { value: init.keyCode }); i.dispatchEvent(e); };
    const commits = () => (t.sink.onCommit as ReturnType<typeof vi.fn>).mock.calls.length;
    let i = open('61'); key(i, 'keydown', { key: 'Unidentified', keyCode: 13 }); expect(commits()).toBe(1);                // check key: keyCode 13 only
    i = open('62'); key(i, 'keyup', { key: 'Enter' }); expect(commits()).toBe(2);                                          // only the keyup arrives
    i = open('63'); i.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertLineBreak', bubbles: true, cancelable: true })); expect(commits()).toBe(3);
    i = open('64'); i.dispatchEvent(new Event('change', { bubbles: true })); expect(commits()).toBe(4);
    i = open('65'); key(i, 'keydown', { key: 'Enter' }); key(i, 'keyup', { key: 'Enter' }); i.dispatchEvent(new FocusEvent('blur')); expect(commits()).toBe(5);   // all of them: still one commit
    expect((t.sink.onCommit as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[1])).toEqual([61, 62, 63, 64, 65]);
    i = open('66'); key(i, 'keydown', { key: 'Unidentified', keyCode: 27 }); expect(commits()).toBe(5);
    t.dispose();
  });
  it('a typable handle gets a value box beside it at rest; typing into it sets the value like a drag', () => {
    const typed: HandleSpec = { ...arrow, base: 12.5, typable: true };
    const t = setup([typed]);
    const box = document.querySelector('.vp-size-label') as HTMLElement;
    expect(box.textContent).toMatch(/12\.5/);
    box.click();
    const input = document.querySelector('.vp-size-label input') as HTMLInputElement;
    expect(input.value).toBe('12.5');
    input.value = '20';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(t.sink.onCommit).toHaveBeenCalledWith('a', 20, [0, 0, 0]);
    t.dispose();
  });
  it('a handle that already has a number label, or is not typable, gets no extra box', () => {
    const label: HandleSpec = { id: 'l', kind: 'label', origin: [0, 0, 0], axis: [1, 0, 0], sizePx: 0, forId: 'a', text: '70 mm' };
    let t = setup([{ ...arrow, base: 3, typable: true }, label]);
    expect(document.querySelectorAll('.vp-size-label').length).toBe(1);
    t.dispose();
    t = setup([{ ...arrow, base: 3 }]);
    expect(document.querySelectorAll('.vp-size-label').length).toBe(0);
    t.dispose();
  });
});

describe('HandleLayer press guard (a press on a face whose handles are not there yet)', () => {
  const pull: HandleSpec = { id: 'p', kind: 'arrow', origin: [0, 0, 0], axis: [1, 0, 0], sizePx: 54, base: 0, scale: 1, grabFace: true };
  const surface = { hit: () => [0, -20, 0] as [number, number, number], click: vi.fn() };
  it('hold: the handles set by the guard get the press, the view never sees it, and new handles under the press keep it', () => {
    const t = setup([]), done = vi.fn();
    t.layer.guard = { press: () => { t.layer.set([pull], t.sink, surface); return 'hold'; }, done };
    t.ev('pointerdown', 400, 445);
    expect(t.later).not.toHaveBeenCalled();
    t.layer.set([{ ...pull, base: 10, scale: 2 }], t.sink, surface);      // the plan arrives before the hand has moved
    t.ev('pointermove', 430, 445);
    expect(t.sink.onStart).toHaveBeenCalledWith('p');
    expect((t.sink.onDrag as ReturnType<typeof vi.fn>).mock.calls.at(-1)![1]).toBeGreaterThan(10);
    t.ev('pointerup', 430, 445);
    expect(t.sink.onCommit).toHaveBeenCalledTimes(1);
    expect(done).not.toHaveBeenCalled();
    t.dispose();
  });
  it('block: nothing is dragged and the view does not turn; a press released in place is still a click', () => {
    const t = setup([]), done = vi.fn();
    t.layer.guard = { press: () => 'block', done };
    t.ev('pointerdown', 400, 445); t.ev('pointermove', 470, 445); t.ev('pointerup', 470, 445);
    expect(t.later).not.toHaveBeenCalled();
    expect(done.mock.calls).toEqual([[null]]);
    t.ev('pointerdown', 400, 445); t.ev('pointerup', 400, 445);
    expect(done.mock.calls[1][0]).not.toBeNull();
    t.dispose();
  });
  it('two fingers: what the first began is called off and the view gets both; a late second finger is ignored', () => {
    const t = setup([]), finger = (type: string, id: number, x: number, at: number) => {
      const e = new MouseEvent(type, { clientX: x, clientY: 445, button: 0, bubbles: true, cancelable: true });
      Object.defineProperties(e, { pointerId: { value: id }, pointerType: { value: 'touch' }, timeStamp: { value: at } });
      t.dom.dispatchEvent(e);
    };
    vi.stubGlobal('PointerEvent', class extends MouseEvent { pointerId: number; pointerType = 'touch'; constructor(n: string, i: PointerEventInit) { super(n, i); this.pointerId = i.pointerId!; } });
    t.layer.guard = { press: () => { t.layer.set([pull], t.sink, surface); return 'hold'; }, done: vi.fn() };
    finger('pointerdown', 1, 400, 0); finger('pointermove', 1, 430, 50);
    expect(t.sink.onStart).toHaveBeenCalledTimes(1);
    finger('pointerdown', 2, 500, 100);
    expect(t.sink.onCancel).toHaveBeenCalledTimes(1);
    expect(t.later.mock.calls.map(([e]) => (e as PointerEvent).pointerId)).toEqual([1, 2]);
    finger('pointerup', 1, 430, 200); finger('pointerup', 2, 500, 200);
    finger('pointerdown', 1, 400, 1000); finger('pointermove', 1, 430, 1050); finger('pointerdown', 2, 500, 1900); finger('pointermove', 2, 600, 1950); finger('pointerup', 2, 600, 2000);
    expect(t.later).toHaveBeenCalledTimes(2);
    finger('pointerup', 1, 430, 2100);
    expect(t.sink.onCommit).toHaveBeenCalledTimes(1);
    const second = new MouseEvent('pointerdown', { clientX: 400, clientY: 445, button: 0, bubbles: true, cancelable: true });
    Object.defineProperties(second, { pointerId: { value: 9 }, pointerType: { value: 'touch' }, isPrimary: { value: false } });
    t.dom.dispatchEvent(second);                                            // the first finger lies beside the part: the view has it
    expect(t.later).toHaveBeenCalledTimes(3);
    vi.unstubAllGlobals();
    t.dispose();
  });
  it('empty space, the other buttons and a handle itself are left alone', () => {
    const t = setup([]), press = vi.fn(() => null);
    t.layer.guard = { press, done: vi.fn() };
    t.ev('pointerdown', 10, 10);
    expect(t.later).toHaveBeenCalledTimes(1);
    t.ev('pointerdown', 10, 10, { button: 2 }); t.ev('pointerdown', 10, 10, { button: 1 });
    expect([t.later.mock.calls.length, press.mock.calls.length]).toEqual([3, 1]);
    t.layer.set([dotAt0], t.sink);
    t.ev('pointerdown', 400, 300);
    expect([press.mock.calls.length, (t.sink.onStart as ReturnType<typeof vi.fn>).mock.calls.length]).toEqual([1, 1]);
    t.dispose();
  });
});

describe('HandleLayer for things that must not cover a handle', () => {
  it('says whether one is under a box in the window, measuring the canvas once', () => {
    const t = setup([arrow]);
    const measure = vi.spyOn(t.dom, 'getBoundingClientRect');
    expect(t.layer.covers(420, 280, 200, 34)).toBe(true);
    expect(measure).toHaveBeenCalledTimes(1);
    expect(t.layer.covers(420, 400, 200, 34)).toBe(false);
    t.dispose();
  });
  it('counts the number labels too, which are not handles but must not be covered either', () => {
    const t = setup([{ ...arrow }, { id: 'n', kind: 'label', origin: [0, 0, 0], axis: [1, 0, 0], text: '20' }]);
    const el = t.dom.parentElement!.querySelector('.vp-size-label') as HTMLElement;
    el.getBoundingClientRect = () => ({ left: 100, top: 500, right: 130, bottom: 518, width: 30, height: 18, x: 100, y: 500, toJSON() {} }) as DOMRect;
    el.style.display = '';
    expect(t.layer.covers(60, 490, 200, 34)).toBe(true);
    expect(t.layer.covers(131, 490, 200, 34)).toBe(false);
    el.style.display = 'none';
    expect(t.layer.covers(60, 490, 200, 34)).toBe(false);
    t.dispose();
  });
  it('keeps the place of a hover reading free before it shows, so a bar put there now is not over it later', () => {
    const t = setup([{ ...dotAt0, hoverReadout: true, base: 20, unit: 'mm' }]);
    // the reading goes above and right of the handle at (400, 300): nothing of the handle itself reaches out there
    expect(t.layer.covers(440, 272, 20, 10)).toBe(true);
    expect(t.layer.covers(440, 330, 20, 10)).toBe(false);
    t.dispose();
  });
});
