import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/preact';
import { NetBar } from './NetBar';
import type { NetView } from './netState';

afterEach(cleanup);
const ok: NetView = { state: 'ok', size: [5, 5], degree: [3, 3], moved: true, freeform: { degreeU: 3, degreeV: 3, spansU: 2, spansV: 2 }, ringHeld: true };
const S = { degreeU: 3, degreeV: 3, spansU: 2, spansV: 2 };

describe('NetBar: the Freeform net', () => {
  it('says it is the Freeform net, that the ring stays, and offers Keep as Freeform when there is something to keep', () => {
    const keep = vi.fn();
    const { getByTestId, queryByTestId } = render(<NetBar view={ok} settings={S} onSettings={() => {}} onKeep={keep} onReset={() => {}} onClose={() => {}} />);
    expect(getByTestId('net-source').textContent).toMatch(/Freeform/);
    expect(getByTestId('net-ring')).toBeTruthy();
    fireEvent.click(getByTestId('net-keep'));
    expect(keep).toHaveBeenCalledTimes(1);
    cleanup();
    const again = render(<NetBar view={ok} settings={S} onSettings={() => {}} onKeep={null} onReset={() => {}} onClose={() => {}} />);
    expect(again.queryByTestId('net-keep')).toBeNull();
    expect(queryByTestId('net-keep')).toBeNull();
  });
  it('the four fields change the settings, whole numbers in range only', () => {
    const set = vi.fn();
    const { getByTestId } = render(<NetBar view={ok} settings={S} onSettings={set} onReset={() => {}} onClose={() => {}} />);
    fireEvent.change(getByTestId('net-spansU'), { target: { value: '4' } });
    expect(set).toHaveBeenLastCalledWith({ ...S, spansU: 4 });
    set.mockClear();
    fireEvent.change(getByTestId('net-degreeU'), { target: { value: '99' } });
    fireEvent.change(getByTestId('net-spansV'), { target: { value: '0' } });
    expect(set).not.toHaveBeenCalled();
  });
  it('says why the face\'s own net is shown when the Freeform net was refused', () => {
    const { getByTestId } = render(<NetBar view={{ state: 'ok', size: [3, 3], degree: [2, 2], ownWhy: 'this face goes round a cylinder' }} settings={S} onSettings={() => {}} onReset={() => {}} onClose={() => {}} />);
    expect(getByTestId('net-source').textContent).toMatch(/cylinder/);
  });
});
