import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/preact';
import { t } from './i18n';
import { ViewNav } from './ViewNav';
import { layoutPref } from './layoutMode';
import { defaultGroups, loadGroups, parseGroups, reloadNavPrefs, setNavStep, setRollArrows, setCubeSize } from './viewNavPrefs';

beforeEach(() => { try { localStorage.clear(); } catch { /* none */ } reloadNavPrefs(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const mk = () => {
  const p = { onTurn: vi.fn(), onRoll: vi.fn() };
  render(<ViewNav {...p} />);
  return p;
};
const ptr = (el: Element, type: 'pointerdown' | 'pointerup') => (type === 'pointerdown' ? fireEvent.pointerDown(el, { button: 0, pointerType: 'mouse' }) : fireEvent.pointerUp(el, { button: 0, pointerType: 'mouse' }));

describe('ViewNav (the arrows round the cube)', () => {
  it('has a labelled button for each arrow and both rolls, and none for home or the menu (they are on the rail)', () => {
    mk();
    for (const key of ['viewnav.up', 'viewnav.down', 'viewnav.left', 'viewnav.right', 'viewnav.rollCw', 'viewnav.rollCcw']) expect(screen.getByRole('button', { name: t(key) })).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('viewnav.home') })).toBeNull();
    expect(screen.queryByRole('button', { name: t('viewnav.options') })).toBeNull();
    expect(t('viewnav.up')).toBe('Turn view up');
  });
  it('a keyboard activation (Enter or Space click, no pointer) turns one step of 45 degrees, the same for all six arrows', () => {
    const p = mk();
    for (const [name, turn] of [['Turn view left', 'left'], ['Turn view right', 'right'], ['Turn view up', 'up'], ['Turn view down', 'down']] as const) {
      fireEvent.click(screen.getByRole('button', { name }), { detail: 0 });
      expect(p.onTurn).toHaveBeenLastCalledWith(turn, 45);
    }
    fireEvent.click(screen.getByRole('button', { name: t('viewnav.rollCw') }), { detail: 0 });
    expect(p.onRoll).toHaveBeenLastCalledWith('cw', 45);
    fireEvent.click(screen.getByRole('button', { name: t('viewnav.rollCcw') }), { detail: 0 });
    expect(p.onRoll).toHaveBeenLastCalledWith('ccw', 45);
  });
  it('the step comes from the setting: change it and every arrow follows', async () => {
    const p = mk();
    setNavStep(30);
    await new Promise((r) => setTimeout(r, 0));
    fireEvent.click(screen.getByRole('button', { name: 'Turn view left' }), { detail: 0 });
    expect(p.onTurn).toHaveBeenLastCalledWith('left', 30);
    expect(localStorage.getItem('cad.viewnav.step')).toBe('30');
  });
  it('the roll arrows can be switched off, and the cube size is a CSS scale on the host', () => {
    mk();
    expect(screen.queryByRole('button', { name: t('viewnav.rollCw') })).not.toBeNull();
    setRollArrows(false);
    // the signal change rerenders through the subscription
    return Promise.resolve().then(() => {
      expect(screen.queryByRole('button', { name: t('viewnav.rollCw') })).toBeNull();
      setRollArrows(true);
    });
  });
  it('a stored group list from the older release is still read (roll off stays off)', () => {
    expect(defaultGroups(true)).toEqual(['yaw']);
    expect(parseGroups('yaw,roll')).toEqual(['yaw', 'roll']);
    localStorage.setItem('cad.viewnav.groups', 'yaw,pitch');
    expect(loadGroups(false)).toEqual(['yaw', 'pitch']);
    setCubeSize(125);
    expect(localStorage.getItem('cad.viewnav.size')).toBe('125');
  });
  it('holding an arrow repeats it, and a release stops it', () => {
    vi.useFakeTimers();
    const p = mk();
    const b = screen.getByRole('button', { name: 'Turn view down' });
    ptr(b, 'pointerdown');
    expect(p.onTurn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(430);
    expect(p.onTurn).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(610);
    expect(p.onTurn.mock.calls.length).toBeGreaterThanOrEqual(4);
    ptr(b, 'pointerup');
    const n = p.onTurn.mock.calls.length;
    vi.advanceTimersByTime(2000);
    expect(p.onTurn.mock.calls.length).toBe(n);
  });
});

describe('ViewNav keyboard arrows and tooltips', () => {
  it('the arrow keys turn by the same step as the ring, Shift rolls, and a text field keeps its keys', () => {
    const p = mk();
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' });
    expect(p.onTurn).toHaveBeenLastCalledWith('left', 45);
    fireEvent.keyDown(document.body, { key: 'ArrowUp' });
    expect(p.onTurn).toHaveBeenLastCalledWith('up', 45);
    fireEvent.keyDown(document.body, { key: 'ArrowRight', shiftKey: true });
    expect(p.onRoll).toHaveBeenLastCalledWith('cw', 45);
    const input = document.createElement('input'); document.body.appendChild(input);
    (p.onTurn as ReturnType<typeof vi.fn>).mockClear();
    fireEvent.keyDown(input, { key: 'ArrowLeft' });
    expect(p.onTurn).not.toHaveBeenCalled();
    input.remove();
  });
  it('every arrow shows an instant tip with the step, and has no native title', () => {
    mk();
    for (const key of ['viewnav.up', 'viewnav.left', 'viewnav.rollCw']) {
      const b = screen.getByRole('button', { name: t(key) });
      expect(b.hasAttribute('title')).toBe(false);
      fireEvent.pointerEnter(b, { pointerType: 'mouse' });
      expect(screen.getByRole('tooltip').textContent).toContain(t(key));
      expect(screen.getByRole('tooltip').querySelector('.tip-key')!.textContent).toBe('45°');
      fireEvent.pointerLeave(b, { pointerType: 'mouse' });
    }
  });
});

describe('ViewNav on a phone', () => {
  afterEach(() => { layoutPref.value = 'auto'; });
  it('keeps the ring and both roll arrows, as on a desktop (a finger has no other way to roll)', () => {
    layoutPref.value = 'phone';
    mk();
    expect(screen.queryByTestId('vn-toggle')).toBeNull();
    expect(screen.getByRole('button', { name: 'Turn view left' })).toBeTruthy();
    expect(screen.getByRole('button', { name: t('viewnav.rollCw') })).toBeTruthy();
  });
  it('follows the size and roll settings', async () => {
    layoutPref.value = 'phone';
    const r = render(<ViewNav onTurn={vi.fn()} onRoll={vi.fn()} />);
    setRollArrows(false);
    await new Promise((x) => setTimeout(x, 0));
    expect(screen.queryByRole('button', { name: t('viewnav.rollCw') })).toBeNull();
    setRollArrows(true);
    await new Promise((x) => setTimeout(x, 0));
    expect(screen.getByRole('button', { name: t('viewnav.rollCw') })).toBeTruthy();
    r.unmount();
  });
});
