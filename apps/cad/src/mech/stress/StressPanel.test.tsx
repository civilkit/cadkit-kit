import { cleanup, fireEvent, render, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StressPanel } from './StressPanel';
import { createStressStore } from './store';
import { sampleSetup } from '../sample';

afterEach(cleanup);

describe('the stress check panel', () => {
  it('offers the parts that carry force, by name, and checks the chosen one', () => {
    const store = createStressStore(), run = vi.spyOn(store, 'run').mockImplementation(async () => {});
    const v = render(<StressPanel store={store} setup={sampleSetup()} names={{ F2: 'Knuckle', F4: 'Arm', F6: 'Rod' }} />);
    const select = v.getByLabelText('Part') as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toContain('Arm');
    expect([...select.options].map((o) => o.textContent)).not.toContain('Rod');
    fireEvent.change(select, { target: { value: 'F4' } });
    fireEvent.click(v.getByTestId('mech-stress-run'));
    expect(run).toHaveBeenCalledWith(sampleSetup(), 'F4');
  });
  it('shows the peak, the safety factor and the deflection', async () => {
    const store = createStressStore();
    const v = render(<StressPanel store={store} setup={sampleSetup()} names={{}} />);
    store.result.value = { part: 'F4', peak: 141.7, deflection: 0.253, safety: 1.76 };
    await waitFor(() => expect(v.getByTestId('mech-stress-result').textContent).toContain('142 MPa'));
    expect(v.getByTestId('mech-stress-result').textContent).toContain('1.8');
    expect(v.getByTestId('mech-stress-result').textContent).toContain('0.253 mm');
  });
});
