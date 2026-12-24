import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/preact';
import { VarsContext } from '@kit/ui';
import { UnderlayPanel, type UnderlayPanelProps } from './UnderlayPanel';
import { setPlaneUp } from './planeNames';
import { newUnderlay } from './underlay';
import './i18n';

afterEach(() => cleanup());

const props = (o: Partial<UnderlayPanelProps> = {}): UnderlayPanelProps => ({
  u: newUnderlay('F3', 'side.png', 'image/png', 'QUJD', 800, 400), calibration: null,
  onChange: vi.fn(), onCalibrate: vi.fn(), onCalibrateCancel: vi.fn(), onCalibrateApply: vi.fn(), onReplace: vi.fn(), onRemove: vi.fn(), onClose: vi.fn(), ...o,
});

describe('UnderlayPanel', () => {
  it('shows the picture and its numbers; the buttons call back', () => {
    const p = props();
    const r = render(<UnderlayPanel {...p} />);
    expect(r.getByTestId('ul-name').textContent).toBe('side.png');
    expect((r.getByTestId('ul-w').querySelector('input') as HTMLInputElement).value).toBe('100');
    expect((r.getByTestId('ul-opacity') as HTMLInputElement).value).toBe('50');
    fireEvent.click(r.getByTestId('ul-calibrate')); expect(p.onCalibrate).toHaveBeenCalled();
    fireEvent.click(r.getByTestId('ul-replace')); expect(p.onReplace).toHaveBeenCalled();
    fireEvent.click(r.getByTestId('ul-remove')); expect(p.onRemove).toHaveBeenCalled();
  });
  it('a number applies on Enter or when the field is left, one edit each; junk or a width of 0 puts the old value back', () => {
    const p = props();
    const r = render(<UnderlayPanel {...p} />);
    const w = r.getByTestId('ul-w').querySelector('input') as HTMLInputElement;
    fireEvent.input(w, { target: { value: '250,5' } });
    expect(p.onChange).not.toHaveBeenCalled();                       // typing alone is not an edit
    fireEvent.keyDown(w, { key: 'Enter' });
    expect(p.onChange).toHaveBeenLastCalledWith({ w: 250.5 });
    const x = r.getByTestId('ul-x').querySelector('input') as HTMLInputElement;
    fireEvent.input(x, { target: { value: '-12' } });
    fireEvent.blur(x);
    expect(p.onChange).toHaveBeenLastCalledWith({ x: -12 });
    const n = (p.onChange as ReturnType<typeof vi.fn>).mock.calls.length;
    fireEvent.input(w, { target: { value: '0' } }); fireEvent.blur(w);
    fireEvent.input(x, { target: { value: 'abc' } }); fireEvent.blur(x);
    expect((p.onChange as ReturnType<typeof vi.fn>).mock.calls.length).toBe(n);
    // the refused width redraws its box with the old value
    expect((r.getByTestId('ul-w').querySelector('input') as HTMLInputElement).value).toBe('100'); expect((r.getByTestId('ul-x').querySelector('input') as HTMLInputElement).value).toBe('0');
  });
  it('opacity, show and lock are one change each; a locked picture cannot be edited or calibrated', () => {
    const p = props();
    const r = render(<UnderlayPanel {...p} />);
    fireEvent.change(r.getByTestId('ul-opacity'), { target: { value: '80' } });
    expect(p.onChange).toHaveBeenLastCalledWith({ opacity: 0.8 });
    fireEvent.click(r.container.querySelector('[data-path="visible"] input')!); expect(p.onChange).toHaveBeenLastCalledWith({ visible: false });
    fireEvent.click(r.container.querySelector('[data-path="locked"] input')!); expect(p.onChange).toHaveBeenLastCalledWith({ locked: true });
    cleanup();
    const q = render(<UnderlayPanel {...props({ u: { ...newUnderlay('F3', 'a.png', 'image/png', 'QUJD', 8, 4), locked: true } })} />);
    expect((q.getByTestId('ul-w').querySelector('input') as HTMLInputElement).disabled).toBe(true);
    expect((q.getByTestId('ul-calibrate') as HTMLButtonElement).disabled).toBe(true);
  });
  it('a number box takes an expression or a variable, evaluated once (one edit)', () => {
    const p = props();
    const r = render(<VarsContext.Provider value={{ vars: [], values: { span: 120 }, errors: {} } as never}><UnderlayPanel {...p} /></VarsContext.Provider>);
    const w = r.getByTestId('ul-w').querySelector('input') as HTMLInputElement;
    fireEvent.input(w, { target: { value: '=span*2' } });
    fireEvent.keyDown(w, { key: 'Enter' });
    expect(p.onChange).toHaveBeenLastCalledWith({ w: 240 });
    expect(r.getByTestId('ul-w').querySelector('.fedit-unit')?.textContent).toBe('mm');   // the unit is inside the box
  });
  it('Escape closes the panel; during calibration it cancels the calibration', () => {
    const p = props();
    const r = render(<UnderlayPanel {...p} />);
    fireEvent.keyDown(r.getByTestId('ul-panel'), { key: 'Escape' });
    expect(p.onClose).toHaveBeenCalledTimes(1);
    cleanup();
    const q = props({ calibration: { step: 'a' } });
    const c = render(<UnderlayPanel {...q} />);
    fireEvent.keyDown(c.getByTestId('ul-panel'), { key: 'Escape' });
    expect(q.onCalibrateCancel).toHaveBeenCalledTimes(1);
    expect(q.onClose).not.toHaveBeenCalled();
  });
  it('calibration: the instruction for each step, then the real distance with Enter or the button', () => {
    const a = { x: 0, y: 0 };
    let r = render(<UnderlayPanel {...props({ calibration: { step: 'a' } })} />);
    expect(r.getByTestId('ul-cal').textContent).toMatch(/first point/);
    cleanup();
    r = render(<UnderlayPanel {...props({ calibration: { step: 'b', a } })} />);
    expect(r.getByTestId('ul-cal').textContent).toMatch(/second point/);
    expect(r.queryByTestId('ul-w')).toBeNull();                      // the fields give way to the steps
    cleanup();
    const p = props({ calibration: { step: 'dist', a, b: { x: 40, y: 0 } }, measured: 40 });
    r = render(<UnderlayPanel {...p} />);
    expect(r.getByTestId('ul-cal').textContent).toMatch(/40 mm apart now/);
    const apply = r.getByTestId('ul-cal-apply') as HTMLButtonElement;
    expect(apply.disabled).toBe(true);
    const real = r.getByTestId('ul-real').querySelector('input') as HTMLInputElement;
    fireEvent.input(real, { target: { value: '80' } });
    expect(apply.disabled).toBe(false);
    fireEvent.keyDown(real, { key: 'Enter' });
    expect(p.onCalibrateApply).toHaveBeenLastCalledWith(80);
    fireEvent.input(real, { target: { value: '-5' } });
    expect(apply.disabled).toBe(true);
    fireEvent.click(r.getByTestId('ul-cal-cancel')); expect(p.onCalibrateCancel).toHaveBeenCalled();
  });
  it('follows left docking offset, toggles Show in 3D, switches standard plane, supports 3D Calibrate, and aligns Ground/Centre', () => {
    const p = props({ u: newUnderlay('front', 'side.png', 'image/png', 'QUJD', 800, 400, 'u9'), left: 12, inSketch: false });
    const r = render(<UnderlayPanel {...p} />);
    expect((r.getByTestId('ul-panel') as HTMLElement).style.left).toBe('12px');
    expect((r.getByTestId('ul-calibrate') as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(r.getByTestId('ul-ground'));
    expect(p.onChange).toHaveBeenLastCalledWith({ y: 25 });
    fireEvent.click(r.getByTestId('ul-centre'));
    expect(p.onChange).toHaveBeenLastCalledWith({ x: 0, y: 0 });
    fireEvent.click(r.container.querySelector('[data-path="showIn3d"] input')!);
    expect(p.onChange).toHaveBeenLastCalledWith({ showIn3d: false });
    fireEvent.change(r.getByTestId('ul-plane'), { target: { value: 'right' } });
    expect(p.onChange).toHaveBeenLastCalledWith({ sketch: 'right' });
  });
  it('in a Z-up part the Plane list names the planes as the tree does (Front is xz, Top is the ground), keeps an image on the Y-up top plane as an other orientation, and Sit on ground is off on the ground', () => {
    setPlaneUp('z');
    try {
      const p = props({ u: newUnderlay('xz', 'side.png', 'image/png', 'QUJD', 800, 400, 'u1'), inSketch: false });
      const r = render(<UnderlayPanel {...p} />);
      const opts = () => [...(r.getByTestId('ul-plane') as HTMLSelectElement).options].map((o) => `${o.value}:${o.textContent}`);
      expect(opts()).toEqual(['xz:Front', 'front:Top', 'yz:Right']);
      expect((r.getByTestId('ul-ground') as HTMLButtonElement).disabled).toBe(false);
      r.rerender(<UnderlayPanel {...props({ u: newUnderlay('front', 'side.png', 'image/png', 'QUJD', 800, 400, 'u1'), inSketch: false })} />);
      expect((r.getByTestId('ul-ground') as HTMLButtonElement).disabled).toBe(true);
      r.rerender(<UnderlayPanel {...props({ u: newUnderlay('top', 'side.png', 'image/png', 'QUJD', 800, 400, 'u1'), inSketch: false })} />);
      expect(opts()).toEqual(['top:Front (other orientation)', 'xz:Front', 'front:Top', 'yz:Right']);
    } finally { setPlaneUp('y'); }
  });
});
