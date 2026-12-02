import { describe, expect, it } from 'vitest';
import { emptyPart } from '@ck/part-model';
import { withPartDefaults } from './partDefaults';

describe('withPartDefaults', () => {
  it('an older document (no bodyRules) is never given the marker; the other empty-part fields are filled in', () => {
    const old = { name: 'Old', features: [{ id: 'F1', type: 'sketch' }], seq: 2 };
    const d = withPartDefaults('script', old) as unknown as Record<string, unknown>;
    expect('bodyRules' in d).toBe(false);
    expect(d.name).toBe('Old');
    expect(d.features).toEqual(old.features);
    const { bodyRules: _m, ...base } = emptyPart('script') as unknown as Record<string, unknown>;
    for (const k of Object.keys(base)) expect(k in d, k).toBe(true);
  });
  it('a document that carries the marker keeps it, and its value', () => {
    expect((withPartDefaults('x', { features: [], bodyRules: 2 }) as unknown as { bodyRules: number }).bodyRules).toBe(2);
    expect((withPartDefaults('x', { features: [], bodyRules: 1 }) as unknown as { bodyRules: number }).bodyRules).toBe(1);
  });
  it('a new document, made with emptyPart itself, gets the marker once the kernel defines it', () => {
    const fresh = emptyPart('n') as unknown as Record<string, unknown>;
    // the marker is the part-model's: present in emptyPart exactly when the kernel version has the join rules
    expect(withPartDefaults('n', fresh) as unknown as Record<string, unknown>).toEqual(fresh);
  });
});
