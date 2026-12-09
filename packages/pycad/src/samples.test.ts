import { describe, expect, it } from 'vitest';
import { PY_SAMPLES } from './samples';
import { runPyCadLive } from './live';

describe('Python sample programs', () => {
  it('have unique ids, titles and a comment', () => {
    expect(new Set(PY_SAMPLES.map((s) => s.id)).size).toBe(PY_SAMPLES.length);
    expect(new Set(PY_SAMPLES.map((s) => s.title)).size).toBe(PY_SAMPLES.length);
    for (const s of PY_SAMPLES) expect(s.code, s.id).toMatch(/^# /m);
  });
  it('each one reads without errors and gives a part', () => {
    for (const s of PY_SAMPLES) {
      const r = runPyCadLive(s.code, s.title);
      expect(r.errors, s.id).toEqual([]);
      expect(r.ok, s.id).toBe(true);
      expect((r.part!.features as unknown[]).length, s.id).toBeGreaterThan(0);
    }
  });
});
