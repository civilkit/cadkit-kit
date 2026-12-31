import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, fireEvent, cleanup, screen } from '@testing-library/preact';
import { BikeFrameWizard } from './BikeFrameWizard';
import { DEFAULT_BIKE_FRAME } from './bikeFrame';

afterEach(cleanup);
const props = () => ({ params: { ...DEFAULT_BIKE_FRAME, tubes: { ...DEFAULT_BIKE_FRAME.tubes } }, onDraft: vi.fn(), onApply: vi.fn(), onCancel: vi.fn() });
const field = (r: { container: Element }, name: string) => r.container.querySelector(`[data-path=${name}] input`) as HTMLInputElement;

describe('BikeFrameWizard', () => {
  it('previews the defaults at once, walks the two steps, and Add frame applies', () => {
    const p = props();
    const r = render(<BikeFrameWizard {...p} />);
    expect(p.onDraft).toHaveBeenCalledTimes(1);
    expect(r.container.querySelector('[data-section=geometry]')).not.toBeNull();
    fireEvent.click(screen.getByTestId('bikeframe-next'));
    expect(r.container.querySelector('[data-section=tubes]')).not.toBeNull();
    expect(screen.getByTestId('bikeframe-readout').textContent).toContain('Wheelbase');
    fireEvent.click(screen.getByTestId('bikeframe-apply'));
    expect(p.onApply).toHaveBeenCalledTimes(1);
  });
  it('a typed angle previews; the reach is typed or follows the wheelbase', () => {
    const p = props();
    const r = render(<BikeFrameWizard {...p} />);
    fireEvent.change(field(r, 'seatAngle'), { target: { value: '74' } });
    expect(p.onDraft).toHaveBeenLastCalledWith(expect.objectContaining({ seatAngle: 74 }));
    expect(field(r, 'wheelbase').disabled).toBe(true);
    fireEvent.change(r.container.querySelector('[data-path=drive] select') as HTMLSelectElement, { target: { value: 'wheelbase' } });
    expect(p.onDraft).toHaveBeenLastCalledWith(expect.objectContaining({ drive: 'wheelbase' }));
  });
  it('a problem blocks Add frame and is named; the preview is not asked for it', async () => {
    const p = props();
    const r = render(<BikeFrameWizard {...p} />);
    const calls = p.onDraft.mock.calls.length;
    fireEvent.change(field(r, 'chainStay'), { target: { value: '100' } });
    expect((await screen.findByTestId('bikeframe-issue')).getAttribute('data-issue')).toBe('stay');
    expect(p.onDraft.mock.calls.length).toBe(calls);
    fireEvent.click(screen.getByTestId('bikeframe-next'));
    expect((screen.getByTestId('bikeframe-apply') as HTMLButtonElement).disabled).toBe(true);
  });
  it('a tube size is typed per tube', () => {
    const p = props();
    const r = render(<BikeFrameWizard {...p} />);
    fireEvent.click(screen.getByTestId('bikeframe-next'));
    fireEvent.change(field(r, 'headD'), { target: { value: '50' } });
    expect(p.onDraft).toHaveBeenLastCalledWith(expect.objectContaining({ tubes: expect.objectContaining({ head: [50, 2] }) }));
  });
  it('a field with focus asks for its guides, typing updates them, leaving or closing clears them', async () => {
    const onGuides = vi.fn();
    const p = { ...props(), onGuides };
    const r = render(<BikeFrameWizard {...p} />);
    const last = () => onGuides.mock.calls[onGuides.mock.calls.length - 1][0] as Array<{ text: string }> | null;
    expect(last()).toBeNull();
    fireEvent.focus(field(r, 'seatAngle'));
    await vi.waitFor(() => expect(last()?.map((m) => m.text)).toEqual(['73°', '540 mm']));
    fireEvent.input(field(r, 'seatAngle'), { target: { value: '68' } });
    expect(last()?.[0].text).toBe('68°');
    fireEvent.blur(field(r, 'seatAngle'));
    await vi.waitFor(() => expect(last()).toBeNull());
    fireEvent.focus(field(r, 'stack'));
    await vi.waitFor(() => expect(last()?.length).toBe(2));
    r.unmount();
    expect(last()).toBeNull();
  });
});

describe('BikeFrameWizard trail', () => {
  it('shows trail and wheel flop beside the head angle and offset, and follows the wheel radius', () => {
    const r = render(<BikeFrameWizard {...props()} />);
    const facts = () => screen.getByTestId('bikeframe-trail').textContent;
    expect(facts()).toContain('Trail');
    expect(facts()).toContain('62 mm');
    expect(facts()).toContain('18 mm');
    fireEvent.change(field(r, 'wheelRadius'), { target: { value: '300' } });
    // (300 cos72 - 45) / sin72 = 50.16
    expect(facts()).toContain('50 mm');
  });
});
