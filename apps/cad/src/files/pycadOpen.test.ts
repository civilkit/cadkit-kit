import { describe, expect, it } from 'vitest';
import { dropKind, OPEN_ACCEPT } from './names';

describe('Sand3D files in the open dialog', () => {
  it('.py is offered and read as a Sand3D program', () => {
    expect(OPEN_ACCEPT).toContain('.py');
    expect(dropKind('arm.py')).toBe('pycad');
    expect(dropKind('ARM.PY')).toBe('pycad');
  });
});
