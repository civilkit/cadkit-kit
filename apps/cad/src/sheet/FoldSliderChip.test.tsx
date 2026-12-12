import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/preact';
import { FoldSliderChip } from './FoldSliderChip';
import { getFoldFraction, setFoldFraction } from './foldFraction';
import '../i18n';

afterEach(() => { cleanup(); setFoldFraction(1); });

describe('fold slider chip (no editor open)', () => {
  it('moves the fraction, shows it and the Folded button returns to 1', () => {
    const r = render(<FoldSliderChip />);
    fireEvent.input(r.container.querySelector('[data-testid="fold-chip-slider"]')!, { target: { value: '0.25' } });
    expect(getFoldFraction()).toBe(0.25);
    expect(r.container.querySelector('.fold-chip-value')!.textContent).toBe('25%');
    fireEvent.click(r.container.querySelector('.fold-chip-reset')!);
    expect(getFoldFraction()).toBe(1);
  });
});
