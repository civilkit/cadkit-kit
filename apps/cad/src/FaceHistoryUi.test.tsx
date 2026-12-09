import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/preact';
import { FaceDots, FaceHistoryPopover } from './FaceHistoryUi';
import { createFaceHistoryStore } from './faceHistoryState';

afterEach(cleanup);
const dot = { face: 'F2.T', at: [0, 0, 0] as [number, number, number], normal: [0, 0, 1] as [number, number, number], count: 3 };

describe('FaceDots', () => {
  it('draws a numbered button per dot and opens on click and right click', () => {
    const onOpen = vi.fn();
    const { getByText } = render(<FaceDots dots={[dot]} place={() => ({ x: 10, y: 10, show: true })} subscribe={() => () => {}} onOpen={onOpen} featureName={(f) => f} />);
    fireEvent.click(getByText('3'));
    fireEvent.contextMenu(getByText('3'));
    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(onOpen.mock.calls[0][0]).toBe('F2.T');
  });
  it('hides a dot that faces away', () => {
    const { getByText } = render(<FaceDots dots={[dot]} place={() => ({ x: 1, y: 1, show: false })} subscribe={() => () => {}} onOpen={() => {}} featureName={(f) => f} />);
    expect((getByText('3') as HTMLElement).style.display).toBe('none');
  });
  it('re-places after a viewport frame', () => {
    let hook: () => void = () => {};
    const place = vi.fn(() => ({ x: 1, y: 1, show: true }));
    render(<FaceDots dots={[dot]} place={place} subscribe={(fn) => { hook = fn; return () => {}; }} onOpen={() => {}} featureName={(f) => f} />);
    const n = place.mock.calls.length;
    hook();
    expect(place.mock.calls.length).toBe(n + 1);
  });
});

describe('FaceHistoryPopover', () => {
  const entries = [
    { id: 'F2', type: 'extrude', name: 'Base', role: 'created' as const, suppressed: false },
    { id: 'F3', type: 'fillet', role: 'used' as const, suppressed: false },
  ];
  it('lists the features and jumps to the one clicked, then closes', () => {
    const onJump = vi.fn(), onClose = vi.fn();
    const { getByText } = render(<FaceHistoryPopover face="F2.T" entries={entries} x={5} y={5} kindLabel={(ty) => ty.toUpperCase()} onJump={onJump} onClose={onClose} />);
    expect(getByText('Base')).toBeTruthy();
    fireEvent.click(getByText('FILLET'));
    expect(onJump).toHaveBeenCalledWith('F3');
    expect(onClose).toHaveBeenCalled();
  });
  it('closes on Escape', () => {
    const onClose = vi.fn();
    render(<FaceHistoryPopover face="F2.T" entries={entries} x={5} y={5} kindLabel={(ty) => ty} onJump={() => {}} onClose={onClose} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});

describe('store', () => {
  it('toggling off closes the popover', () => {
    const s = createFaceHistoryStore();
    s.toggle(); s.show('F2.T', 1, 2);
    expect(s.open.value?.face).toBe('F2.T');
    s.toggle();
    expect(s.open.value).toBeNull();
  });
});
