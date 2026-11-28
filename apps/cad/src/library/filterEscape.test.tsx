// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/preact';
import '../i18n';
import { FilterBar } from './FilterBar';

afterEach(cleanup);

describe('Escape in the library search', () => {
  const bar = (q: string, onQ: (v: string) => void) =>
    render(<FilterBar entries={[]} q={q} category="all" tags={[]} onQ={onQ} onFilter={() => undefined} />);
  it('clears the text first and does not reach the dialog', () => {
    const onQ = vi.fn(); const outer = vi.fn();
    const r = bar('bolt', onQ);
    r.container.addEventListener('keydown', outer);
    fireEvent.keyDown(r.container.querySelector('input')!, { key: 'Escape' });
    expect(onQ).toHaveBeenCalledWith('');
    expect(outer).not.toHaveBeenCalled();
  });
  it('lets Escape through when the box is already empty', () => {
    const onQ = vi.fn(); const outer = vi.fn();
    const r = bar('', onQ);
    r.container.addEventListener('keydown', outer);
    fireEvent.keyDown(r.container.querySelector('input')!, { key: 'Escape' });
    expect(onQ).not.toHaveBeenCalled();
    expect(outer).toHaveBeenCalled();
  });
});
