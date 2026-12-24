import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/preact';
import './i18n';
import { ListSelect, type ListOption } from './ListSelect';

afterEach(cleanup);
const options: ListOption[] = [
  { value: 'std:front', label: 'Front' },
  { value: 'feature:F3', label: 'F3', secondary: 'Plane -(X)*(Y) from Right' },
  { value: 'std:top', label: 'Top', why: 'not now' },
  { value: 'std:right', label: 'Right' },
];

const setup = (extra: Record<string, unknown> = {}) => {
  const p = { onChange: vi.fn(), onHover: vi.fn() };
  const m = render(<ListSelect value="std:front" options={options} label="Base plane" {...p} {...extra} />);
  const btn = m.container.querySelector('button') as HTMLButtonElement;
  return { p, btn, ...m };
};
const opts = (_c?: Element) => Array.from(document.querySelectorAll('[role=option]')) as HTMLElement[];

describe('ListSelect', () => {
  it('shows the chosen option on the button and opens a listbox of role=option rows with primary and secondary text', () => {
    const { btn, container } = setup({ value: 'feature:F3' });
    expect(btn.textContent).toContain('F3');
    expect(btn.textContent).toContain('Plane -(X)*(Y) from Right');
    expect(document.querySelector('[role=listbox]')).toBeNull();
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(opts(container).length).toBe(4);
    expect(opts(container)[1].querySelector('.lsel-secondary')!.textContent).toBe('Plane -(X)*(Y) from Right');
    expect(opts(container)[1].getAttribute('aria-selected')).toBe('true');
  });

  it('hovering an option reports its value and leaving the list reports null', () => {
    const { p, btn, container } = setup();
    fireEvent.click(btn);
    p.onHover.mockClear();
    fireEvent.mouseEnter(opts(container)[1]);
    expect(p.onHover).toHaveBeenLastCalledWith('feature:F3');
    fireEvent.mouseEnter(opts(container)[3]);
    expect(p.onHover).toHaveBeenLastCalledWith('std:right');
    fireEvent.mouseLeave(document.querySelector('[role=listbox]')!);
    expect(p.onHover).toHaveBeenLastCalledWith(null);
  });

  it('a click chooses the option, calls onChange once, closes, and clears the highlight', () => {
    const { p, btn, container } = setup();
    fireEvent.click(btn);
    fireEvent.mouseEnter(opts(container)[3]);
    fireEvent.click(opts(container)[3]);
    expect(p.onChange).toHaveBeenCalledTimes(1);
    expect(p.onChange).toHaveBeenCalledWith('std:right');
    expect(document.querySelector('[role=listbox]')).toBeNull();
    expect(p.onHover).toHaveBeenLastCalledWith(null);
  });

  it('the arrow keys move the highlight (skipping a disabled option) and report it; Enter chooses', () => {
    const { p, btn, container } = setup();
    fireEvent.keyDown(btn, { key: 'ArrowDown' });   // opens on the current value
    expect(p.onHover).toHaveBeenLastCalledWith('std:front');
    fireEvent.keyDown(btn, { key: 'ArrowDown' });
    expect(p.onHover).toHaveBeenLastCalledWith('feature:F3');
    expect(btn.getAttribute('aria-activedescendant')).toBe(opts(container)[1].id);
    fireEvent.keyDown(btn, { key: 'ArrowDown' });   // Top is greyed out
    expect(p.onHover).toHaveBeenLastCalledWith('std:right');
    fireEvent.keyDown(btn, { key: 'ArrowUp' });
    expect(p.onHover).toHaveBeenLastCalledWith('feature:F3');
    fireEvent.keyDown(btn, { key: 'End' });
    expect(p.onHover).toHaveBeenLastCalledWith('std:right');
    fireEvent.keyDown(btn, { key: 'Home' });
    expect(p.onHover).toHaveBeenLastCalledWith('std:front');
    fireEvent.keyDown(btn, { key: 'ArrowDown' });
    fireEvent.keyDown(btn, { key: 'Enter' });
    expect(p.onChange).toHaveBeenCalledWith('feature:F3');
    expect(document.querySelector('[role=listbox]')).toBeNull();
    expect(p.onHover).toHaveBeenLastCalledWith(null);
  });

  it('Escape closes the list, clears the highlight and is not passed on to the editor', () => {
    const outer = vi.fn();
    const { p, btn, container } = setup();
    container.addEventListener('keydown', outer);
    fireEvent.keyDown(btn, { key: 'ArrowDown' });
    outer.mockClear();
    fireEvent.keyDown(btn, { key: 'Escape' });
    expect(document.querySelector('[role=listbox]')).toBeNull();
    expect(p.onHover).toHaveBeenLastCalledWith(null);
    expect(p.onChange).not.toHaveBeenCalled();
    expect(outer).not.toHaveBeenCalled();
  });

  it('a click outside closes it and clears the highlight; a greyed option cannot be chosen', async () => {
    const { p, btn, container } = setup();
    fireEvent.click(btn);
    fireEvent.click(opts(container)[2]);
    expect(p.onChange).not.toHaveBeenCalled();
    expect(document.querySelector('[role=listbox]')).not.toBeNull();
    fireEvent(document.body, new Event('pointerdown', { bubbles: true }));
    await waitFor(() => expect(document.querySelector('[role=listbox]')).toBeNull());
    expect(p.onHover).toHaveBeenLastCalledWith(null);
  });

  it('only one list is open at a time', () => {
    const m = render(<><ListSelect value="a" options={[{ value: 'a', label: 'A' }]} onChange={() => {}} label="one" /><ListSelect value="b" options={[{ value: 'b', label: 'B' }]} onChange={() => {}} label="two" /></>);
    const [b1, b2] = Array.from(m.container.querySelectorAll('button'));
    fireEvent.click(b1);
    expect(document.querySelectorAll('[role=listbox]').length).toBe(1);
    fireEvent.click(b2);
    expect(document.querySelectorAll('[role=listbox]').length).toBe(1);
    expect(b1.getAttribute('aria-expanded')).toBe('false');
    expect(b2.getAttribute('aria-expanded')).toBe('true');
  });

  it('keeps a hidden native select with the same value contract, and clears the highlight when it unmounts open', () => {
    const { p, btn, container, unmount } = setup();
    const native = container.querySelector('select') as HTMLSelectElement;
    expect(native.value).toBe('std:front');
    fireEvent.change(native, { target: { value: 'std:right' } });
    expect(p.onChange).toHaveBeenCalledWith('std:right');
    fireEvent.click(btn);
    p.onHover.mockClear();
    unmount();
    expect(p.onHover).toHaveBeenCalledWith(null);
  });
});
