// How many kernels may build at once: the picture always has a core of its own.
import { expect, it } from 'vitest';
import { builders } from './pool';

it('leaves one core to the picture, and builds two at once at most on four or fewer', () => {
  expect([1, 2, 3, 4, 6, 8].map((n) => builders(n))).toEqual([1, 1, 2, 2, 5, 7]);
});
