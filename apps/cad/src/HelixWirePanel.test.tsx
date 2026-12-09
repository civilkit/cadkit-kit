import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/preact';
import { HelixWirePanel } from './HelixWirePanel';
import { DEFAULT_WIRE, type WireOptions } from './helixWire';

afterEach(cleanup);
const shape = { pitch: 6, radius: 10, revolutions: 5, height: 30 };
const mk = (o: Partial<WireOptions> = {}, sh: typeof shape | null = shape) => {
  const onChange = vi.fn();
  render(<HelixWirePanel options={{ ...DEFAULT_WIRE, ...o }} shape={sh} defaultDiameter={sh ? 2.4 : null} onChange={onChange} />);
  return onChange;
};

describe('Helix editor: Add a wire along the helix', () => {
  it('is off by default and shows only the checkbox', () => {
    mk();
    expect((document.querySelector('[data-hw="on"]') as HTMLInputElement).checked).toBe(false);
    expect(document.querySelector('[data-hw="profile"]')).toBeNull();
  });
  it('turning it on reports the change', () => {
    const on = mk();
    fireEvent.click(document.querySelector('[data-hw="on"]')!);
    expect(on).toHaveBeenCalledWith({ on: true });
  });
  it('when on: profile, diameter (default shown), end, result and body, with the defaults End / Solid spring / New body', () => {
    mk({ on: true, profile: 'polygon' });
    expect((document.querySelector('[data-hw="diameter"]') as HTMLInputElement).value).toBe('2.4');
    expect((document.querySelector('[data-hw="at"]') as HTMLSelectElement).value).toBe('end');
    expect((document.querySelector('[data-hw="result"]') as HTMLSelectElement).value).toBe('solid');
    expect((document.querySelector('[data-hw="body"]') as HTMLSelectElement).value).toBe('new');
  });
  it('a round solid spring has no end choice (it is one pipe along the whole helix)', () => {
    mk({ on: true });
    expect(document.querySelector('[data-hw="at"]')).toBeNull();
    expect(document.querySelector('.fedit-note')!.textContent).toContain('Pipe');
  });
  it('typing a diameter and picking choices report patches', () => {
    const on = mk({ on: true, profile: 'polygon' });
    fireEvent.input(document.querySelector('[data-hw="diameter"]')!, { target: { value: '3' } });
    expect(on).toHaveBeenCalledWith({ diameter: 3 });
    fireEvent.change(document.querySelector('[data-hw="result"]')!, { target: { value: 'profile' } });
    expect(on).toHaveBeenCalledWith({ result: 'profile' });
    fireEvent.change(document.querySelector('[data-hw="at"]')!, { target: { value: 'start' } });
    expect(on).toHaveBeenCalledWith({ at: 'start' });
  });
  it('warns when the wire would touch the next coil or is thicker than the helix radius', () => {
    mk({ on: true, diameter: 6 });
    expect(document.querySelector('[data-warn="touch"]')).toBeTruthy();
    cleanup();
    mk({ on: true, diameter: 12 });
    expect(document.querySelector('[data-warn="radius"]')).toBeTruthy();
    cleanup();
    mk({ on: true, diameter: 2 });
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });
  it('says when the pitch is an expression and no check can be shown', () => {
    mk({ on: true }, null);
    expect(document.body.textContent).toContain('expression');
  });
});
