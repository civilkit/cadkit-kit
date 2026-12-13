// Timings of the real motion path: a sweep (default 200 coarse steps) and a study solve (N poses, contact on) on the assembly samples.
// Opt-in measurement (CK_SWEEP_BUDGET=1, or a file named .sweep-budget in the kit root, with CK_WASM; its first line may list samples): it prints the numbers the pose budget is set from.
import { existsSync, readFileSync } from 'node:fs';
import { afterEach, describe, it } from 'vitest';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory, type ViewSink } from '../controller';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
const MARK = `${process.cwd()}/.sweep-budget`;
const NAMES = ((process.env.CK_SWEEP_SAMPLES ?? (existsSync(MARK) ? readFileSync(MARK, 'utf8').trim() : '')) || 'assembly-block-bolt,assembly-hinge-door,assembly-gear-train,assembly-pin-distance-mate,assembly-centred-pin').split(',');

describe('motion budget timings', { skip: !process.env.CK_WASM || !process.env.CK_SWEEP_BUDGET && !existsSync(MARK) }, () => {
  for (const name of NAMES) {
    it(name, async () => {
      const doc = JSON.parse(readFileSync(`${process.cwd()}/apps/cad/public/samples/${name}.ckpart`, 'utf8')) as PartDoc;
      const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {}, setThreads() {} };
      const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
      const c = new Controller({ store: createStore(), view, kernel });
      let t = performance.now();
      await c.load(doc);
      const out: string[] = [`${name}: load ${Math.round(performance.now() - t)} ms`];
      const base = await c.solvePoses([], { contact: false });
      const drivers = base && 'drivers' in base ? base.drivers : [];
      out.push(`drivers ${drivers.map((d) => `${d.mate}:${d.kind}`).join(',') || 'none'}`);
      for (const d of drivers.slice(0, 2)) {
        const span = d.unit === 'deg' ? 90 : 30;
        t = performance.now();
        const s = await c.sweepDriver({ driver: d.mate, from: 0, to: span });
        const ms = Math.round(performance.now() - t);
        out.push(`sweep ${d.mate} 0..${span}${d.unit}: ${ms} ms, ${s && 'posesSolved' in s ? s.posesSolved : '?'} poses, stop ${s && 'stop' in s ? (s.stop as { reason: string }).reason : JSON.stringify(s)}`);
      }
      if (drivers[0]) {
        for (const n of [50, 200, 600]) {
          const poses = Array.from({ length: n }, (_, i) => ({ [drivers[0].mate]: (i / (n - 1)) * 20 }));
          t = performance.now();
          const r = await c.solvePoses(poses, { contact: true });
          out.push(`solvePoses x${n} contact: ${Math.round(performance.now() - t)} ms (${r && 'poses' in r ? r.poses.filter((p) => p.ok).length : '?'} ok)`);
        }
      }
      console.log('BUDGET ' + out.join(' | '));
    }, 1_200_000);
  }
});
