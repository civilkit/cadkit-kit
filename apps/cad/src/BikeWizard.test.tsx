import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, fireEvent, cleanup, screen } from '@testing-library/preact';
import { BikeWizard } from './BikeWizard';
import { DEFAULT_BIKE } from './bikeGear';

afterEach(cleanup);
const props = () => ({ params: { ...DEFAULT_BIKE }, onDraft: vi.fn(), onApply: vi.fn(), onCancel: vi.fn() });

describe('BikeWizard', () => {
  it('previews the defaults at once and walks the three steps', () => {
    const p = props();
    const r = render(<BikeWizard {...p} />);
    expect(p.onDraft).toHaveBeenCalledTimes(1);
    expect(r.container.querySelector('[data-section=ring]')).not.toBeNull();
    fireEvent.click(screen.getByTestId('bike-next'));
    expect(r.container.querySelector('[data-section=cassette]')).not.toBeNull();
    fireEvent.click(screen.getByTestId('bike-next'));
    expect(r.container.querySelector('[data-section=chain]')).not.toBeNull();
  });
  it('a typed tooth list changes the cassette and previews it', () => {
    const p = props();
    const r = render(<BikeWizard {...p} step="cassette" />);
    const input = r.container.querySelector('[data-path=cassetteTeeth] input') as HTMLInputElement;
    fireEvent.input(input, { target: { value: '12 14 16' } });
    expect(p.onDraft).toHaveBeenLastCalledWith(expect.objectContaining({ cassette: expect.objectContaining({ teeth: [12, 14, 16] }) }));
  });
  it('the chain is off by default; turning it on reports links, length and the adjusted centre distance', () => {
    const p = props();
    const r = render(<BikeWizard {...p} step="chain" />);
    expect(r.container.querySelector('[data-k=links]')).toBeNull();
    fireEvent.change(r.container.querySelector('[data-path=chainMode] select')!, { target: { value: 'simple' } });
    expect(Number(r.container.querySelector('[data-k=links]')!.textContent)).toBeGreaterThan(90);
    expect(r.container.querySelector('[data-k=length]')!.textContent).toMatch(/mm/);
    expect(screen.getByTestId('bike-centre-note')).toBeTruthy();
  });
  it('Links mode with many links warns', () => {
    const r = render(<BikeWizard {...props()} step="chain" />);
    fireEvent.change(r.container.querySelector('[data-path=chainMode] select')!, { target: { value: 'links' } });
    expect(r.container.querySelector('[data-issue=tooMany]')).not.toBeNull();
  });
  it('a problem blocks Add and says what it is; colliding sprockets are named', () => {
    const p = props();
    const r = render(<BikeWizard {...p} step="chain" />);
    fireEvent.change(r.container.querySelector('[data-path=chainMode] select')!, { target: { value: 'simple' } });
    fireEvent.click(screen.getByTestId('bike-back'));
    fireEvent.input(r.container.querySelector('[data-path=centre] input')!, { target: { value: '100' } });
    fireEvent.change(r.container.querySelector('[data-path=centre] input')!, { target: { value: '100' } });
    fireEvent.click(screen.getByTestId('bike-next'));
    expect(screen.getByTestId('bike-issue').getAttribute('data-issue')).toBe('collide');
    expect((screen.getByTestId('bike-apply') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('bike-apply'));
    expect(p.onApply).not.toHaveBeenCalled();
  });
  it('Add applies the record; Escape cancels', () => {
    const p = props();
    render(<BikeWizard {...p} step="chain" />);
    fireEvent.click(screen.getByTestId('bike-apply'));
    expect(p.onApply).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByTestId('bike-wizard'), { key: 'Escape' });
    expect(p.onCancel).toHaveBeenCalled();
  });
});
