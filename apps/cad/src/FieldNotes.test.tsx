import { describe, expect, it, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/preact';
import { FieldWarn, InfoTip, Readout } from './FieldNotes';

afterEach(cleanup);

describe('FieldNotes', () => {
  it('Readout shows label and value rows and leaves out empty values', () => {
    const r = render(<Readout testid="ro" rows={[['Cell size', '6 mm'], ['Wall', '']]} />);
    const el = r.getByTestId('ro');
    expect(el.textContent).toBe('Cell size6 mm');
    expect(el.querySelectorAll('.fedit-ro-row')).toHaveLength(1);
  });
  it('InfoTip opens on click, closes on Esc, on the button again and on a click elsewhere', async () => {
    const r = render(<div><InfoTip text="Why this is so" /><span data-testid="out">x</span></div>);
    const b = r.getByTestId('info-tip');
    expect(b.getAttribute('aria-expanded')).toBe('false');
    expect(r.queryByText('Why this is so')).toBeNull();
    fireEvent.click(b);
    expect(r.getByText('Why this is so').getAttribute('role')).toBe('note');
    expect(b.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(b, { key: 'Escape' });
    expect(r.queryByText('Why this is so')).toBeNull();
    fireEvent.click(b); fireEvent.click(b);
    expect(r.queryByText('Why this is so')).toBeNull();
    fireEvent.click(b);
    await new Promise((res) => setTimeout(res, 120));   // the listener is added in an effect
    r.getByTestId('out').dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await new Promise((res) => setTimeout(res, 120));
    expect(r.queryByText('Why this is so')).toBeNull();
  });
  it('InfoTip links the button to its text, and Esc closes it from anywhere', async () => {
    const r = render(<InfoTip text="Why" />);
    const b = r.getByTestId('info-tip');
    fireEvent.click(b);
    const note = r.getByText('Why');
    expect(note.id).not.toBe('');
    expect(b.getAttribute('aria-controls')).toBe(note.id);
    expect(b.getAttribute('aria-describedby')).toBe(note.id);
    await new Promise((res) => setTimeout(res, 120));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await new Promise((res) => setTimeout(res, 120));
    expect(r.queryByText('Why')).toBeNull();
  });
  it('Readout is a description list', () => {
    const r = render(<Readout testid="ro" rows={[['Cell size', '6 mm']]} />);
    expect(r.getByTestId('ro').querySelector('dl dt')!.textContent).toBe('Cell size');
    expect(r.getByTestId('ro').querySelector('dl dd')!.textContent).toBe('6 mm');
  });
  it('FieldWarn is a polite status with the text', () => {
    const r = render(<FieldWarn testid="w" text="Use fewer rows." />);
    expect(r.getByTestId('w').getAttribute('role')).toBe('status');
    expect(r.getByTestId('w').getAttribute('aria-live')).toBe('polite');
    expect(r.getByTestId('w').textContent).toContain('Use fewer rows.');
  });
});
