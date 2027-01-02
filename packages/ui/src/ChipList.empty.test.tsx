import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/preact';
import { ChipList } from './ChipList';

afterEach(cleanup);

describe('a chip list with nothing in it', () => {
  const props = { removeLabel: () => 'Remove', onRemove: () => {} };
  it('is not drawn: its frame read as an empty text box', () => {
    expect(render(<ChipList {...props} items={[]} />).container.querySelector('.chips')).toBeNull();
  });
  it('is drawn for an item, or for what the caller puts in it', () => {
    expect(render(<ChipList {...props} items={[{ key: 'a', label: 'A' }]} />).container.querySelectorAll('.chip')).toHaveLength(1);
    expect(render(<ChipList {...props} items={[]}><li>more</li></ChipList>).container.querySelector('.chips')).not.toBeNull();
  });
});
