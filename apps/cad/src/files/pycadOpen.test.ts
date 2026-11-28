import { describe, expect, it } from 'vitest';
import { dropKind, OPEN_ACCEPT } from './names';

describe('Python CAD files in the open dialog', () => {
  it('.py is offered and read as a Python CAD program', () => {
    expect(OPEN_ACCEPT).toContain('.py');
    expect(dropKind('arm.py')).toBe('pycad');
    expect(dropKind('ARM.PY')).toBe('pycad');
  });
});
