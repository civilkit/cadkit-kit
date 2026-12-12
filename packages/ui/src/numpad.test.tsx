import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/preact';
import { applyPadKey, keyEnabled, setNumpadMode } from './numpad';
import { ExprInput } from './ExprInput';

afterEach(() => { cleanup(); setNumpadMode('auto'); });

describe('pad editing', () => {
  it('a digit replaces the selection, or goes in at the caret', () => {
    expect(applyPadKey('11.78', 0, 5, '5')).toEqual({ text: '5', caret: 1 });
    expect(applyPadKey('12', 1, 1, '3')).toEqual({ text: '132', caret: 2 });
  });
  it('delete takes the selection, or the character before the caret, and does nothing at the start', () => {
    expect(applyPadKey('123', 0, 3, 'del')).toEqual({ text: '', caret: 0 });
    expect(applyPadKey('123', 2, 2, 'del')).toEqual({ text: '13', caret: 1 });
    expect(applyPadKey('123', 0, 0, 'del')).toEqual({ text: '123', caret: 0 });
  });
  it('a count has no point; a plain number has no operators, and a minus only to start', () => {
    expect(keyEnabled('.', { integer: true }, '')).toBe(false);
    expect(keyEnabled('+', { plain: true }, '')).toBe(false);
    expect(keyEnabled('-', { plain: true, canNegate: true }, '')).toBe(true);
    expect(keyEnabled('-', { plain: true, canNegate: true }, '5')).toBe(false);
    expect(keyEnabled('-', { plain: true, canNegate: false }, '')).toBe(false);
    expect(keyEnabled('*', {}, '5')).toBe(true);
  });
});

describe('ExprInput with the pad', () => {
  it('shows the pad on focus, takes keys without the system keyboard, and abc switches to the full keyboard', async () => {
    setNumpadMode('on');
    const values: Array<number | string> = [];
    const r = render(<ExprInput value={11.78} label="Depth" onValue={(v) => values.push(v)} />);
    const input = r.container.querySelector('input') as HTMLInputElement;
    expect(input.inputMode).toBe('none');
    expect(r.container.querySelector('.numpad')).toBeNull();
    fireEvent.focus(input);
    await new Promise((x) => setTimeout(x, 5));
    expect(r.container.querySelector('.numpad')).not.toBeNull();
    // the pad covers the sheet the field is in: it says which field it types into and shows the number
    expect(r.container.querySelector('.np-name')!.textContent).toBe('Depth');
    expect(r.container.querySelector('.np-val')!.textContent).toBe('11.78');
    fireEvent.pointerDown(r.container.querySelector('[data-key="2"]')!);
    expect(r.container.querySelector('.np-val')!.textContent).toBe('2');
    expect(values.at(-1)).toBe(2);                                         // the whole value was selected on focus, so the key replaced it
    fireEvent.pointerDown(r.container.querySelector('[data-key="del"]')!);
    expect(input.value).toBe('');
    fireEvent.pointerDown(r.container.querySelector('[data-key="formula"]')!);
    await new Promise((x) => setTimeout(x, 5));
    expect(input.inputMode).toBe('text');
    expect(r.container.querySelector('.numpad')).toBeNull();
  });
  it('without the pad mode the field keeps the decimal keyboard', () => {
    setNumpadMode('off');
    const r = render(<ExprInput value={5} label="Depth" onValue={() => {}} />);
    expect((r.container.querySelector('input') as HTMLInputElement).inputMode).toBe('decimal');
  });
});
