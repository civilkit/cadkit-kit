import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { PY_SAMPLES } from './samples';
import { runPyCadLive } from './live';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

describe('Python sample programs against the kernel', { skip: !process.env.CK_WASM }, () => {
  for (const s of PY_SAMPLES) {
    it(`${s.id} builds a valid solid with no errors`, async () => {
      const r = runPyCadLive(s.code, s.title);
      expect(r.ok, s.id).toBe(true);
      const sess = await Session.open(r.part as unknown as PartDoc);
      sessions.push(sess);
      const f = await sess.facts();
      expect(f.volume, s.id).toBeGreaterThan(1);
      expect(f.faces.length, s.id).toBeGreaterThan(3);
    }, 120000);
  }
});
