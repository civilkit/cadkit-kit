// Move a folder: laid out as the positioning ball's number dialogs (no inline styles, no native number spinners), Enter moves, a bad number blocks Move.
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/preact';
import { MoveGroupDialog } from './MoveGroupDialog';
import './i18n';

afterEach(cleanup);

describe('MoveGroupDialog', () => {
  const mount = () => {
    const onChange = vi.fn(), onMove = vi.fn(), onCancel = vi.fn();
    const r = render(<MoveGroupDialog name="Legs" count={4} onChange={onChange} onMove={onMove} onCancel={onCancel} />);
    const box = (a: string) => r.getByTestId('move-group-' + a) as HTMLInputElement;
    return { ...r, onChange, onMove, onCancel, box };
  };
  it('uses the shared dialog rows: text inputs with the mm unit beside them, no inline style', () => {
    const m = mount();
    expect(m.container.querySelector('[style]')).toBeNull();
    expect(m.container.querySelectorAll('.set-row .tb-field input[type="text"]').length).toBe(3);
    expect(m.container.querySelector('input[type="number"]')).toBeNull();
    expect([...m.container.querySelectorAll('.tb-unit')].map((e) => e.textContent)).toEqual(['mm', 'mm', 'mm']);
  });
  it('each change previews; Move and Enter commit the typed distances; a value that is not a number blocks Move', () => {
    const m = mount();
    const ok = m.getByTestId('move-group-ok') as HTMLButtonElement;
    expect(ok.disabled).toBe(true);
    fireEvent.input(m.box('y'), { target: { value: '12.5' } });
    expect(m.onChange).toHaveBeenLastCalledWith([0, 12.5, 0]);
    fireEvent.input(m.box('z'), { target: { value: 'abc' } });
    expect(ok.disabled).toBe(true);
    expect(m.box('z').getAttribute('aria-invalid')).toBe('true');
    fireEvent.input(m.box('z'), { target: { value: '-3' } });
    expect(ok.disabled).toBe(false);
    fireEvent.keyDown(m.box('z'), { key: 'Enter' });
    expect(m.onMove).toHaveBeenLastCalledWith([0, 12.5, -3]);
    fireEvent.click(ok);
    expect(m.onMove).toHaveBeenCalledTimes(2);
  });
});
