import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/preact';
import { BusyOverlay } from './BusyOverlay';

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('BusyOverlay', () => {
  it('stays hidden for quick work and appears after the delay with a running timer', () => {
    vi.useFakeTimers();
    render(<BusyOverlay busy={true} onCancel={() => {}} delayMs={400} />);
    expect(screen.queryByText(/Rebuilding model/)).toBeNull();
    act(() => { vi.advanceTimersByTime(450); });
    expect(screen.getByText(/Rebuilding model/)).toBeTruthy();
    act(() => { vi.advanceTimersByTime(1400); });
    expect(screen.getByText(/1\.[5-9] s/)).toBeTruthy();
  });
  it('never shows when the work finishes before the delay', () => {
    vi.useFakeTimers();
    const { rerender } = render(<BusyOverlay busy={true} onCancel={() => {}} delayMs={400} />);
    act(() => { vi.advanceTimersByTime(200); });
    rerender(<BusyOverlay busy={false} onCancel={() => {}} delayMs={400} />);
    act(() => { vi.advanceTimersByTime(600); });
    expect(screen.queryByText(/Rebuilding model/)).toBeNull();
  });
  it('calls onCancel from the Cancel button', () => {
    vi.useFakeTimers();
    const onCancel = vi.fn();
    render(<BusyOverlay busy={true} onCancel={onCancel} delayMs={0} />);
    act(() => { vi.advanceTimersByTime(50); });
    fireEvent.click(screen.getByText('Cancel'));
    expect(onCancel).toHaveBeenCalled();
  });
  it('adds the seconds to a custom label when asked, so a long step shows that it is still going', () => {
    vi.useFakeTimers();
    render(<BusyOverlay busy={true} onCancel={() => {}} delayMs={0} label="Building part" showElapsed />);
    act(() => { vi.advanceTimersByTime(3200); });
    expect(screen.getByText('Building part 3 s')).toBeTruthy();
  });
  it('keeps the clock in its own element, apart from a long line, and shows the note only after 10 s', () => {
    vi.useFakeTimers();
    const since = Date.now();
    render(<BusyOverlay busy={true} onCancel={() => {}} delayMs={0} showElapsed since={since} label="Rebuilding a very long name of a feature that would be cut: 120 / 480" hint="A big part takes minutes." />);
    act(() => { vi.advanceTimersByTime(3000); });
    expect(screen.getByTestId('busy-clock').textContent).toBe('0:03');
    expect(screen.getByText(/Rebuilding a very long name/).textContent).not.toMatch(/0:0\d/);
    expect(screen.queryByText('A big part takes minutes.')).toBeNull();
    act(() => { vi.advanceTimersByTime(8000); });
    expect(screen.getByText('A big part takes minutes.')).toBeTruthy();
    expect(screen.getByTestId('busy-clock').textContent).toBe('0:11');
  });
  it('leaves the Cancel button out of work that cannot be stopped', () => {
    vi.useFakeTimers();
    render(<BusyOverlay busy={true} onCancel={() => {}} delayMs={0} label="Building part" cancelable={false} />);
    act(() => { vi.advanceTimersByTime(50); });
    expect(screen.getByText('Building part')).toBeTruthy();
    expect(screen.queryByText('Cancel')).toBeNull();
  });
  it('draws a share bar, a moving one for null, and none when no fraction is given', () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<BusyOverlay busy={true} onCancel={() => {}} delayMs={0} label="x" fraction={0.4} />);
    act(() => { vi.advanceTimersByTime(10); });
    expect(container.querySelector('.busy-bar > i')!.getAttribute('style')).toContain('40%');
    expect(container.querySelector('[role=progressbar]')!.getAttribute('aria-valuenow')).toBe('40');
    rerender(<BusyOverlay busy={true} onCancel={() => {}} delayMs={0} label="x" fraction={null} />);
    expect(container.querySelector('.busy-bar.moving')).not.toBeNull();
    rerender(<BusyOverlay busy={true} onCancel={() => {}} delayMs={0} label="x" />);
    expect(container.querySelector('.busy-bar')).toBeNull();
  });
  it('with `since` shows one m:ss clock from that time, and the hint line', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    const { container } = render(<BusyOverlay busy={true} onCancel={() => {}} delayMs={0} label="Importing a" showElapsed since={1_000_000 - 94_000} hint="A large file can take several minutes." />);
    act(() => { vi.advanceTimersByTime(10); });
    expect(screen.getByText('Importing a')).toBeTruthy();
    expect(screen.getByTestId('busy-clock').textContent).toBe('1:34');
    expect(container.querySelector('.busy-hint')!.textContent).toContain('several minutes');
  });
});
