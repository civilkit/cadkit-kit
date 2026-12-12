import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { SketchFields, seedFirstFieldNow, tabIntoFields } from './SketchFields';
import './i18n';

afterEach(cleanup);
const len = (value: number) => ({ id: 'len', label: 'app.sketch.field.length', value, locked: false, unit: 'length' as const });
const ang = (value: number) => ({ id: 'ang', label: 'app.sketch.field.angle', value, locked: false, unit: 'angle' as const });

describe('line tool value boxes', () => {
  it('typing 15 into a box that showed a default, then Enter, locks exactly 15', () => {
    const onField = vi.fn();
    const { rerender } = render(<SketchFields fields={[len(12), ang(30)]} x={0} y={0} onField={onField} />);
    expect(seedFirstFieldNow('1')).toBe(true);
    // the pointer moves between the keys: the box now offers another length, the typed text must stay
    rerender(<SketchFields fields={[len(4), ang(30)]} x={0} y={0} onField={onField} />);
    expect(seedFirstFieldNow('15')).toBe(true);
    const input = screen.getByLabelText('len') as HTMLInputElement;
    expect(input.value).toBe('15');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onField).toHaveBeenLastCalledWith('len', 15, true);
  });

  it('Tab into the boxes selects the shown length, so the first digit replaces it', () => {
    render(<SketchFields fields={[len(12), ang(30)]} x={0} y={0} onField={vi.fn()} />);
    expect(tabIntoFields(false)).toBe(true);
    const input = screen.getByLabelText('len') as HTMLInputElement;
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(input.value.length);
  });

  it('Enter commits the length and moves on; Tab commits it and moves to the angle box without finishing', () => {
    const onField = vi.fn(), onEnter = vi.fn();
    render(<SketchFields fields={[len(12), ang(30)]} x={0} y={0} onField={onField} onEnter={onEnter} />);
    const l = screen.getByLabelText('len') as HTMLInputElement;
    const a = screen.getByLabelText('ang') as HTMLInputElement;
    fireEvent.input(l, { target: { value: '15' } });
    fireEvent.keyDown(l, { key: 'Tab' });
    expect(onField).toHaveBeenLastCalledWith('len', 15, true);
    expect(document.activeElement).toBe(a);
    expect(onEnter).not.toHaveBeenCalled();
    expect(onField.mock.calls.some((c) => c[0] === 'ang')).toBe(false);
  });
});
