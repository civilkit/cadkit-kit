import { describe, expect, it } from 'vitest';
import { BODY_RULES } from './import';
import { kernelStepTools } from './kernelResolvers';

describe('kernelStepTools', () => {
  it('the part it builds to read a STEP as a feature carries bodyRules 2, like every part of the importer', async () => {
    const parts: Array<Record<string, unknown>> = [];
    // a kernel that reads the text, gives a volume, and records each part it is asked to rebuild
    const k = {
      request: async (m: Record<string, unknown>) => {
        if (m.type === 'regen') { parts.push(m.part as Record<string, unknown>); return { ok: true, result: { errors: [] } }; }
        if (m.type === 'massProps') return { ok: true, result: { volume: 1000 } };
        return { ok: true, result: { errors: [] } };
      },
    };
    const n = await kernelStepTools(async () => k as never).normalizeStep('ISO-10303-21; END-ISO-10303-21;');
    expect(n).toMatchObject({ ok: true, volume: 1000 });
    expect(parts.length).toBeGreaterThan(0);
    for (const p of parts) expect(p).toMatchObject({ format: 'ck-part', bodyRules: BODY_RULES });
  });
});
