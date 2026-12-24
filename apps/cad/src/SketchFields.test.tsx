import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { KeyboardPrimer, PRIMER_ID, SketchFields, seedsField, toolTakesKey, isFieldCommandKey, armKeyboardPrime, focusSketchField, primeSketchKeyboard, parseTyped, stepText, tabIntoFields } from './SketchFields';
import './i18n';

afterEach(cleanup);
const field = { id: 'len', label: 'app.sketch.field.length', value: 7, locked: false, unit: 'length' as const };

describe('parseTyped', () => {
  it('reads decimals, a comma as the point, and refuses what is not a number', () => {
    expect(parseTyped('3.5')).toBe(3.5);
    expect(parseTyped(' 3,5 ')).toBe(3.5);
    expect(parseTyped('-0.25')).toBe(-0.25);
    expect(parseTyped('3.')).toBe(3);
    expect(parseTyped('')).toBeNull();
    expect(parseTyped('abc')).toBeNull();
    expect(parseTyped('1e999')).toBeNull();
  });
});

describe('SketchFields', () => {
  it('keeps what is typed while the field has focus: 3, 3. and 3.5 all stay as typed', () => {
    const onField = vi.fn();
    render(<SketchFields fields={[field]} x={0} y={0} onField={onField} />);
    const input = screen.getByLabelText('len') as HTMLInputElement;
    input.focus();
    for (const typed of ['3', '3.', '3.5']) {
      fireEvent.input(input, { target: { value: typed } });
      expect(input.value).toBe(typed);
    }
    expect(onField).toHaveBeenLastCalledWith('len', 3.5, false);
  });
  it('Enter locks the typed value', () => {
    const onField = vi.fn();
    render(<SketchFields fields={[field]} x={0} y={0} onField={onField} />);
    const input = screen.getByLabelText('len') as HTMLInputElement;
    fireEvent.input(input, { target: { value: '12.5' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onField).toHaveBeenLastCalledWith('len', 12.5, true);
  });
  it('Enter on a box nobody edited locks the exact value behind the 2-decimal text, an edited box locks what was typed', () => {
    const onField = vi.fn();
    render(<SketchFields fields={[{ ...field, value: 21.2132 }]} x={0} y={0} onField={onField} />);
    const input = screen.getByLabelText('len') as HTMLInputElement;
    expect(input.value).toBe('21.21');
    input.focus();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onField).toHaveBeenLastCalledWith('len', 21.2132, true);
    fireEvent.input(input, { target: { value: '21.21' } });   // the user types the same text: that is their value now
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onField.mock.calls.at(-1)![1]).toBeCloseTo(21.21, 9);
  });
  it('a phone check key that arrives as keyCode 13 under another key name locks the value too', () => {
    const onField = vi.fn();
    render(<SketchFields fields={[field]} x={0} y={0} onField={onField} />);
    const input = screen.getByLabelText('len') as HTMLInputElement;
    fireEvent.input(input, { target: { value: '9' } });
    fireEvent.keyDown(input, { key: 'Unidentified', keyCode: 13 });
    expect(onField).toHaveBeenLastCalledWith('len', 9, true);
  });
  it('shows the current value when nothing is being typed', () => {
    render(<SketchFields fields={[{ ...field, value: 3.14159 }]} x={0} y={0} onField={() => {}} />);
    expect((screen.getByLabelText('len') as HTMLInputElement).value).toBe('3.14');
  });
  it('name = value defines the parameter, then locks the value linked to it', async () => {
    const onField = vi.fn(), onDefine = vi.fn().mockResolvedValue(true);
    render(<SketchFields fields={[field]} x={0} y={0} onField={onField} onDefine={onDefine} />);
    const input = screen.getByLabelText('len') as HTMLInputElement;
    fireEvent.input(input, { target: { value: 'w = 4*2' } });
    expect(onField).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onDefine).toHaveBeenCalledWith('w', '=4*2', 'mm');
    await Promise.resolve(); await Promise.resolve();
    expect(onField).toHaveBeenLastCalledWith('len', 8, true, 'w');
  });
  it('a refused definition locks nothing, and without onDefine the text is just an expression', async () => {
    const onField = vi.fn(), onDefine = vi.fn().mockResolvedValue(false);
    render(<SketchFields fields={[field]} x={0} y={0} onField={onField} onDefine={onDefine} />);
    const input = screen.getByLabelText('len') as HTMLInputElement;
    fireEvent.input(input, { target: { value: 'w = 4' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await Promise.resolve(); await Promise.resolve();
    expect(onField).not.toHaveBeenCalled();
  });
});

describe('SketchFields: tooltip', () => {
  it('a field with a tip names itself with the unit in the tooltip of its label', () => {
    render(<SketchFields fields={[{ ...field, id: 'radius', label: 'app.sketch.field.radius', tip: 'app.sketch.field.radiusTip' }, { ...field, id: 'diameter', label: 'app.sketch.field.diameter', tip: 'app.sketch.field.diameterTip' }]} x={0} y={0} onField={vi.fn()} />);
    const titles = Array.from(document.querySelectorAll('.sketch-fields label')).map((l) => l.getAttribute('title'));
    expect(titles).toEqual(['Radius (mm): half the width of the circle', 'Diameter (mm): the full width of the circle']);
  });
});

describe('SketchFields: relative angle switch', () => {
  it('shows a labelled switch beside the angle box and sends the turn event', () => {
    const onField = vi.fn();
    const ang = { id: 'ang', label: 'app.sketch.field.angle', value: 30, locked: false, unit: 'angle' as const, toggle: { id: 'turn', on: false, label: 'app.sketch.field.turn', tip: 'app.sketch.field.turn.tipOff' } };
    render(<SketchFields fields={[field, ang]} x={0} y={0} onField={onField} />);
    const btn = screen.getByTestId('field-turn');
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    expect(btn.getAttribute('aria-label')).toBeTruthy();
    fireEvent.click(btn);
    expect(onField).toHaveBeenLastCalledWith('turn', 1, false);
  });
});

describe('SketchFields: typing that starts with no field focused', () => {
  const len = { id: 'len', label: 'app.sketch.field.length', value: 0, locked: false, unit: 'length' as const };
  const ang = { id: 'ang', label: 'app.sketch.field.angle', value: -90, locked: false, unit: 'angle' as const };
  it('the first field takes the whole seed, replacing its text, and has focus', () => {
    const onField = vi.fn();
    const { rerender } = render(<SketchFields fields={[len, ang]} x={0} y={0} onField={onField} seed={{ n: 0, text: '' }} />);
    rerender(<SketchFields fields={[len, ang]} x={0} y={0} onField={onField} seed={{ n: 1, text: '1' }} />);
    const input = screen.getByLabelText('len') as HTMLInputElement;
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('1');
    // the next fast key arrives before the field had focus in the browser: the seed holds both characters
    rerender(<SketchFields fields={[len, ang]} x={0} y={0} onField={onField} seed={{ n: 2, text: '10' }} />);
    expect(input.value).toBe('10');
    expect(onField).toHaveBeenLastCalledWith('len', 10, false);
  });
  it('a seed that is already there when the fields appear (first render) is applied too', () => {
    render(<SketchFields fields={[len, ang]} x={0} y={0} onField={vi.fn()} seed={{ n: 3, text: '180' }} />);
    expect((screen.getByLabelText('len') as HTMLInputElement).value).toBe('180');
  });
  it('every field selects its text when it gets focus, so typing replaces it', () => {
    render(<SketchFields fields={[len, ang]} x={0} y={0} onField={vi.fn()} />);
    const a = screen.getByLabelText('ang') as HTMLInputElement;
    a.value = '-90';
    a.focus();
    expect(a.selectionStart).toBe(0);
    expect(a.selectionEnd).toBe(a.value.length);
  });
  it('the value box widens when a long expression is typed', () => {
    render(<SketchFields fields={[field]} x={0} y={0} onField={vi.fn()} />);
    const input = screen.getByLabelText('len') as HTMLInputElement;
    input.focus();
    fireEvent.input(input, { target: { value: '=width*2+wall*3+depth/4' } });
    expect(parseInt(input.style.width)).toBeGreaterThan(64);
  });
});

describe('step arrows in a value box', () => {
  it('steps a plain number by 1, Shift 10, Alt 0.1, without float noise', () => {
    expect(stepText('7', 1)).toBe('8');
    expect(stepText('7', -1)).toBe('6');
    expect(stepText('7', 1, { shift: true })).toBe('17');
    expect(stepText('0.3', 1, { alt: true })).toBe('0.4');
    expect(stepText('0.1', -1, { alt: true })).toBe('0');
    expect(stepText('2,5', 1)).toBe('3.5');
    expect(stepText('3', 1, { alt: true }, true)).toBe('4');   // a count stays whole
  });
  it('leaves expressions, names and empty text alone', () => {
    expect(stepText('=w*2', 1)).toBeNull();
    expect(stepText('wall', 1)).toBeNull();
    expect(stepText('w = 5', 1)).toBeNull();
    expect(stepText('', 1)).toBeNull();
  });
  it('ArrowUp and ArrowDown in the field change the live value; an expression is not touched', () => {
    const onField = vi.fn();
    render(<SketchFields fields={[field]} x={0} y={0} onField={onField} />);
    const input = screen.getByLabelText('len') as HTMLInputElement;
    fireEvent.input(input, { target: { value: '10' } });
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(input.value).toBe('11');
    expect(onField).toHaveBeenLastCalledWith('len', 11, false);
    fireEvent.keyDown(input, { key: 'ArrowDown', shiftKey: true });
    expect(onField).toHaveBeenLastCalledWith('len', 1, false);
    fireEvent.keyDown(input, { key: 'ArrowUp', altKey: true });
    expect(onField).toHaveBeenLastCalledWith('len', 1.1, false);
    fireEvent.input(input, { target: { value: '=w*2' } });
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(input.value).toBe('=w*2');
    fireEvent.input(input, { target: { value: '5' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onField).toHaveBeenLastCalledWith('len', 5, true);
  });
});

describe('the keyboard after a finger or pen lift (iOS only raises it for a focus() inside the gesture handler)', () => {
  it('focusSketchField focuses and selects the first value field at once, and says so', () => {
    const { container } = render(<SketchFields fields={[field]} x={10} y={10} onField={() => {}} />);
    const input = container.querySelector('.sketch-fields input') as HTMLInputElement;
    expect(focusSketchField()).toBe(true);
    expect(document.activeElement).toBe(input);
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(input.value.length);
  });
  it('with no field on screen it reports false and moves nothing', () => {
    render(<div />);
    expect(focusSketchField()).toBe(false);
  });
  it('focus is called synchronously from the pointerup handler path, on the primer when the field has not rendered yet', () => {
    const spy = vi.spyOn(HTMLElement.prototype, 'focus');
    const seen: string[] = [];
    const { container } = render(<div><KeyboardPrimer /><div data-testid="canvas" onPointerUp={() => { primeSketchKeyboard(); seen.push((document.activeElement as HTMLElement | null)?.id ?? ''); }} /></div>);
    fireEvent.pointerUp(container.querySelector('[data-testid="canvas"]')!, { pointerType: 'pen' });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([PRIMER_ID]);   // already focused when the handler returns, with no waiting for a render
    spy.mockRestore();
  });
  it('a focus made in pointerup is lost to the mousedown that follows, so the click after the lift makes it', () => {
    const { container } = render(<div><KeyboardPrimer /><button data-testid="canvas" /></div>);
    const canvas = container.querySelector('[data-testid="canvas"]') as HTMLElement;
    armKeyboardPrime();
    fireEvent.pointerUp(canvas, { pointerType: 'touch' });
    expect(document.activeElement?.id).not.toBe(PRIMER_ID);   // nothing yet: pointerup does not focus
    fireEvent.click(canvas);
    expect(document.activeElement?.id).toBe(PRIMER_ID);       // in the click, synchronously
    (document.activeElement as HTMLElement).blur();
    fireEvent.click(canvas);                                  // one-shot: a later click does not steal the focus
    expect(document.activeElement?.id).not.toBe(PRIMER_ID);
  });
  it('an armed focus that sees no click is dropped after 600 ms', () => {
    vi.useFakeTimers();
    const { container } = render(<div><KeyboardPrimer /><button data-testid="canvas" /></div>);
    armKeyboardPrime();
    vi.advanceTimersByTime(700);
    fireEvent.click(container.querySelector('[data-testid="canvas"]')!);
    expect(document.activeElement?.id).not.toBe(PRIMER_ID);
    vi.useRealTimers();
  });
  it('the field that appears afterwards takes the focus from the primer (the keyboard stays up between boxes)', async () => {
    const view = render(<div><KeyboardPrimer /></div>);
    expect(primeSketchKeyboard()).toBe(true);
    expect(document.activeElement?.id).toBe(PRIMER_ID);
    view.rerender(<div><KeyboardPrimer /><SketchFields fields={[field]} x={1} y={1} seed={{ n: 1, text: null }} onField={() => {}} /></div>);
    await Promise.resolve();
    expect(document.activeElement?.closest('.sketch-fields')).not.toBeNull();
  });
  it('with useField off the primer is focused even when a field is on screen (the shape being finished takes its fields with it)', () => {
    render(<div><KeyboardPrimer /><SketchFields fields={[field]} x={1} y={1} onField={() => {}} /></div>);
    expect(primeSketchKeyboard(document, window, false)).toBe(true);
    expect(document.activeElement?.id).toBe(PRIMER_ID);
  });
  it('the primer lets go when no field comes', () => {
    vi.useFakeTimers();
    render(<KeyboardPrimer />);
    primeSketchKeyboard();
    expect(document.activeElement?.id).toBe(PRIMER_ID);
    vi.advanceTimersByTime(1600);
    expect(document.activeElement?.id).not.toBe(PRIMER_ID);
    vi.useRealTimers();
  });
  it('the primer is a 16 px, hidden, unsuggestive number box', () => {
    const { container } = render(<KeyboardPrimer />);
    const el = container.querySelector('#' + PRIMER_ID) as HTMLInputElement;
    expect(el.getAttribute('inputmode')).toBe('decimal');
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.getAttribute('autocorrect')).toBe('off');
  });
});

describe('typing a variable name with no field focused', () => {
  const rad = { id: 'rad', label: 'app.sketch.field.radius', value: 0, locked: false, unit: 'length' as const };
  it('letters and underscores seed the first field like digits, so a name is not dropped', () => {
    for (const k of ['v', 'a', 'r', '1', '_', 'W']) expect(seedsField(k, 'arc-centre')).toBe(true);
    expect(seedsField('+', 'circle')).toBe(false);
    expect(seedsField('Enter', 'circle')).toBe(false);
    expect(seedsField('v', 'circle', undefined, { metaKey: true })).toBe(false);
  });
  it('a letter the tool reads as its own command still goes to the tool', () => {
    expect(seedsField('m', 'polygon')).toBe(false);
    expect(seedsField('x', 'mirror')).toBe(false);   // Mirror's line step reads X and Y itself (the origin's axes)
    expect(seedsField('Y', 'mirror')).toBe(false);
    expect(seedsField('w', 'mirror')).toBe(true);
    expect(seedsField('a', 'line')).toBe(false);
    expect(seedsField('r', 'dimension', ['h', 'v', 'a', 'r'])).toBe(false);
    expect(seedsField('d', 'circle', ['r'])).toBe(true);
  });
  it('the keys a tool promises in its hint reach it: Symmetric X / Y, Bridge 1 / 2 (they never become text in a box the tool does not have)', () => {
    expect(seedsField('x', 'symmetric')).toBe(false);   // "press X or Y for an origin axis" once two points are picked
    expect(seedsField('Y', 'symmetric')).toBe(false);
    expect(seedsField('2', 'bridge')).toBe(false);      // curvature (G2) after the first end is picked
    expect(seedsField('1', 'bridge')).toBe(false);
    expect(seedsField('2', 'circle')).toBe(true);
    // with nothing in progress only the Bridge's 1 / 2 go to the tool; Symmetric's X stays the Construction shortcut until two points are picked
    expect(toolTakesKey('2', 'bridge')).toBe(true);
    expect(toolTakesKey('x', 'symmetric')).toBe(false);
    expect(toolTakesKey('2', 'line')).toBe(false);
    expect(toolTakesKey('2', 'bridge', { ctrlKey: true })).toBe(false);
  });
  it('a seeded name passes through the field as an expression', () => {
    const onField = vi.fn();
    const { rerender } = render(<SketchFields fields={[rad]} x={0} y={0} onField={onField} seed={{ n: 0, text: '' }} />);
    for (const [n, text] of [[1, 'v'], [2, 'va'], [3, 'var'], [4, 'var1']] as const) rerender(<SketchFields fields={[rad]} x={0} y={0} onField={onField} seed={{ n, text }} />);
    expect((screen.getByLabelText('rad') as HTMLInputElement).value).toBe('var1');
  });
  it('a key typed in a focused field does not reach shortcut handlers above it', () => {
    const seen = vi.fn();
    addEventListener('keydown', seen);
    render(<SketchFields fields={[rad]} x={0} y={0} onField={() => {}} />);
    const input = screen.getByLabelText('rad');
    fireEvent.keyDown(input, { key: 'r' });
    fireEvent.keyDown(input, { key: '_' });
    expect(seen).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'z', metaKey: true });   // a chord is not text: it may still reach undo
    expect(seen).toHaveBeenCalledTimes(1);
    removeEventListener('keydown', seen);
  });
});

describe('Tab with value boxes on screen and none focused', () => {
  const two = [field, { ...field, id: 'ang', label: 'app.sketch.field.angle' }];
  it('Tab focuses the first box, Shift+Tab the last; Tab inside a box moves to the next one', () => {
    render(<SketchFields fields={two} x={0} y={0} onField={vi.fn()} />);
    const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('.sketch-fields input'));
    expect(tabIntoFields(false)).toBe(true);
    expect(document.activeElement).toBe(inputs[0]);
    inputs[0].blur();
    expect(tabIntoFields(true)).toBe(true);
    expect(document.activeElement).toBe(inputs[1]);
    inputs[0].focus();
    fireEvent.keyDown(inputs[0], { key: 'Tab' });
    expect(document.activeElement).toBe(inputs[1]);
  });
  it('with no boxes it reports false', () => { expect(tabIntoFields(false)).toBe(false); });
});

describe('a field you did not type in stays free', () => {
  const ang = { id: 'ang', label: 'app.sketch.field.angle', value: 30, locked: false, unit: 'angle' as const };
  it('Tab through an untouched box only moves on; a typed one locks', () => {
    const onField = vi.fn();
    render(<SketchFields fields={[field, ang]} x={0} y={0} onField={onField} />);
    const [len, a] = [screen.getByLabelText('len'), screen.getByLabelText('ang')] as HTMLInputElement[];
    len.focus();
    fireEvent.keyDown(len, { key: 'Tab' });
    expect(onField).not.toHaveBeenCalledWith('len', expect.anything(), true);
    fireEvent.input(a, { target: { value: '45' } });
    fireEvent.keyDown(a, { key: 'Tab' });
    expect(onField).toHaveBeenLastCalledWith('ang', 45, true);
  });
  it('emptying a typed box clears the field instead of locking it', () => {
    const onField = vi.fn();
    render(<SketchFields fields={[field]} x={0} y={0} onField={onField} />);
    const input = screen.getByLabelText('len') as HTMLInputElement;
    fireEvent.input(input, { target: { value: '12' } });
    fireEvent.input(input, { target: { value: '' } });
    expect(onField).toHaveBeenLastCalledWith('len', null, false);
    fireEvent.keyDown(input, { key: 'Tab' });
    expect(onField).not.toHaveBeenCalledWith('len', expect.anything(), true);
  });
  it('emptying a locked box clears the lock', () => {
    const onField = vi.fn();
    render(<SketchFields fields={[{ ...field, locked: true }]} x={0} y={0} onField={onField} />);
    const input = screen.getByLabelText('len') as HTMLInputElement;
    fireEvent.input(input, { target: { value: '' } });
    expect(onField).toHaveBeenLastCalledWith('len', null, false);
  });
});

describe('a switch of a value box (polygon to side, line turn) is also in a strip that holds still', () => {
  const radius = { id: 'radius', label: 'app.sketch.field.radius', value: 20, locked: false, unit: 'length' as const, toggle: { id: 'mode', on: false, label: 'app.sketch.field.polyMode', tip: 'app.sketch.field.polyMode.tipOff' } };
  it('the strip is outside the box that follows the pointer and does not move with it; a click flips the switch', () => {
    const onField = vi.fn();
    const r = render(<SketchFields fields={[radius]} x={100} y={100} onField={onField} />);
    const strip = r.container.querySelector('.sketch-tool-strip') as HTMLElement;
    expect(strip).toBeTruthy();
    expect(r.container.querySelector('.sketch-fields')!.contains(strip)).toBe(false);
    const where = strip.getAttribute('style');
    r.rerender(<SketchFields fields={[radius]} x={400} y={300} onField={onField} />);
    expect((r.container.querySelector('.sketch-tool-strip') as HTMLElement).getAttribute('style')).toBe(where);
    const btn = strip.querySelector('[data-testid="strip-mode"]') as HTMLButtonElement;
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(btn);
    expect(onField).toHaveBeenLastCalledWith('mode', 1, false);
  });
  it('no switch, no strip', () => {
    const r = render(<SketchFields fields={[field]} x={0} y={0} onField={vi.fn()} />);
    expect(r.container.querySelector('.sketch-tool-strip')).toBeNull();
  });
});
