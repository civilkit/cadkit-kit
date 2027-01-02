// Pulling a flat face in the app (docs/live-pull-app.md): point at a face, an arrow appears, pull it, and the whole part follows. This hook
// only joins the parts: FacePull (@kit/live-view) runs the gesture, @kit/live-pull finds the numbers, the viewport draws the live body.
import { useEffect, useRef } from 'preact/hooks';
import type { JSX } from 'preact';
import type { EditOp } from '@ck/session';
import type { Store } from '@kit/store';
import type { Viewport } from '@kit/viewport';
import { anchorOf, facesInView, FacePull, Planner, PullShelf, BetweenSource, stopsOf, type PartJson, type PullKernels, type PullPlan, type PullViewport, type ReplyBody } from '@kit/live-view';
import type { Controller } from '../controller';
import { t } from '../i18n';
import { editOf } from './commit';
import { livePool, livePoolStarted } from './pool';
import { PullChoice, PullHint, PullMeanings, PullMeter, PullRow } from './PullUi';
import { patchOf, pullRow, RowAfterPull } from './row';
import { meterNow, pullDone, pullNow } from './state';

export interface LivePullDeps {
  controller: Controller;
  store: Store;
  viewport(): Viewport | null;
  commitInPlace(ops: EditOp[]): Promise<void>;
  wasmUrl(): string;
  /** The setting is on and nothing else uses the canvas (an editor, a sketch, other handles). */
  on: boolean;
  /** Other handles (the size box, an arrow of an editor) are on screen: they are not taken away. */
  others: boolean;
  meter: boolean;
}

/** The part as the pool's own kernel built it: what the solver and the arrow work from. */
interface Ready { revision: unknown; doc: PartJson; reply: unknown; body: ReplyBody; kernels: PullKernels; planner: Planner; shelf: PullShelf }

/** A part that takes longer than this to build once cannot follow a hand. */
const TOO_SLOW_MS = 4000;
/** One that takes less than this is made ready again right after every edit, not only when a face is pointed at. */
const QUICK_MS = 600;
const coarse = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

export function useLivePull(p: LivePullDeps): { hint: JSX.Element; meanings: JSX.Element; meter: JSX.Element | null; pull: FacePull } {
  const ref = useRef(p);
  ref.current = p;
  const ready = useRef<Ready | null>(null), busy = useRef<unknown>(null), took = useRef(Infinity), kept = useRef<unknown>(null), pullRef = useRef<FacePull | null>(null);

  /** Build the part in the pool once per revision; null when it cannot be pulled (too slow, or the pool sees another part than the screen shows). */
  const prepare = async (): Promise<Ready | null> => {
    const { controller, wasmUrl } = ref.current, revision = controller.revision, doc = controller.document() as unknown as PartJson | null;
    if (ready.current?.revision === revision) return ready.current;
    if (!doc || busy.current === revision) return null;
    busy.current = revision;
    const ks = await livePool(wasmUrl(), coarse()), t0 = performance.now(), ask = { type: 'regen', tag: 'pull', part: doc };
    // every worker builds it, so that each can go on from there
    for (const w of ks.workers.slice(1)) void w.request({ ...ask, opts: { noView: true } });
    const r = await ks.workers[0].request(ask), reply = r.result as { body: ReplyBody } | undefined, shown = controller.bodyFaces()?.faceIds;
    took.current = performance.now() - t0;
    if (!r.ok || !reply?.body || took.current > TOO_SLOW_MS || !shown || shown.length !== reply.body.faces.length) return null;
    if (ref.current.controller.revision !== revision) return null;
    ready.current?.shelf.close(); ready.current?.planner.close();
    const planner = new Planner(ks.pool, doc, reply), now = (ready.current = { revision, doc, reply, body: reply.body, kernels: ks, planner, shelf: new PullShelf(ks.front, planner, (q) => { const a = anchorOf(reply.body, (q.solver as { face: string }).face), v = ref.current.viewport(); return a && v ? stopsOf(q, v.worldPerPixel(a), planner.reach) : []; }) });
    // plans for the faces in view, while the hand is still on its way
    const vp = ref.current.viewport();
    if (vp && ref.current.on) pullRef.current?.prepare(facesInView(reply.body, vp.cameraState().pos));
    return now;
  };

  /** One undo step. False when the part stayed as it was. */
  const commit = async (plan: PullPlan, d: number, before: PartJson): Promise<boolean> => {
    const { controller, commitInPlace } = ref.current, edit = editOf(before, plan, d), was = controller.revision;
    if ('ops' in edit) await commitInPlace(edit.ops); else await controller.applyDocPatch(edit.patch, t('pull.reason', { what: plan.label }));
    kept.current = controller.revision;
    return controller.revision !== was;
  };

  const rowRef = useRef<RowAfterPull | null>(null), row = (rowRef.current ??= new RowAfterPull({
    async fit(face, before, after) {
      const { refills } = await import('@kit/live-pull'), ks = await livePool(ref.current.wasmUrl(), coarse()), w = ks.workers[ks.workers.length - 1];
      const r = await w.request({ type: 'regen', tag: 'refill', part: after });
      return r.ok && r.result ? refills({ face, request: (m) => w.request(m), before: before as never, after: { doc: after as never, reply: r.result } }) : null;
    },
    async replace(before, to) {
      const { controller } = ref.current;
      // something else happened to the part: its last step is not the pull any more
      if (!ref.current.on || kept.current !== controller.revision) return false;
      await controller.undo();
      const good = (await controller.applyDocPatch(patchOf(before, to), t('pull.reason', { what: pullRow.value?.what ?? '' })).catch(() => ({ ok: false }))).ok;
      if (!good) await controller.redo();
      kept.current = controller.revision;
      return good;
    },
  }));
  /** The part was pulled: is there a row on it that could be fitted to the new size? */
  const offerRow = (plan: PullPlan, before: { doc: PartJson; reply: unknown }): void => {
    const now = ref.current.controller.document() as unknown as PartJson | null;
    if (now) void row.offer((plan.solver as { face: string }).face, before, now);
  };

  if (!pullRef.current) {
    /** The part before the last pull. */
    let from: { doc: PartJson; reply: unknown } | null = null;
    pullRef.current = new FacePull({
      viewport: () => ref.current.viewport() as unknown as PullViewport | null,
      part: () => ready.current!.doc,
      body: () => ready.current?.body ?? null,
      plan: (face) => ready.current!.planner.plan(face),
      ahead: (faces) => { const r = ready.current; void r?.planner.ahead(faces, () => r.shelf.ahead(faces)); },
      source: (plan, body, size) => { const { kernels: ks, shelf } = ready.current!; return ks.live ? shelf.take(plan) : new BetweenSource(ks.workers, plan, body, { size }); },
      warm: (plan) => { const r = ready.current; if (r?.kernels.live) r.shelf.warm(plan); },
      commit: async (plan, d) => {
        const { doc, reply } = ready.current!, good = await commit(plan, d, doc);
        from = { doc, reply };
        if (good) offerRow(plan, from);
        return good;
      },
      // the same pull with the other choice: the first one is taken back, so it stays one undo step
      instead: async (plan, d, before) => {
        const { controller } = ref.current;
        row.forget();
        await controller.undo();
        const good = await commit(plan, d, before).catch(() => false);
        if (!good) await controller.redo();
        kept.current = controller.revision;
        if (good && from) offerRow(plan, from);
        return good;
      },
      sayDone: (x) => { pullDone.value = x; },
      say: (s) => { pullNow.value = s; if (s?.phase === 'pulling') row.forget(); },
      grabFace: () => false,
      coarse,
      onFrame: () => { if (ref.current.meter) meterNow.value = pullRef.current!.meter.read(); },
      ended: (m) => { if (ref.current.meter) meterNow.value = m.read(); },
      words: { looking: t('pull.looking'), notFlat: '' },
    });
  }
  const pull = pullRef.current;

  // pointing at a face: the viewport already says which one through the store
  useEffect(() => {
    if (!p.on) return;
    let last: string | null = null, wait: ReturnType<typeof setTimeout> | null = null;
    const flat = (r: Ready, name: string | null) => (name && r.body.faces.some((f) => f.id === name && f.planar) ? name : null);
    const stop = p.store.hover.subscribe((name) => {
      last = name;
      if (ready.current?.revision === ref.current.controller.revision) { pull.hover(flat(ready.current, name)); return; }
      if (wait) clearTimeout(wait);
      if (name && ref.current.viewport()?.live.possible) wait = setTimeout(() => { void prepare().then((r) => { if (r && last) pull.hover(flat(r, last)); }, () => { /* no pool: the app works as before */ }); }, 200);
    });
    // changed in some other way than by the last pull: that one can no longer be changed over
    if (kept.current !== p.controller.revision && !pull.done?.busy && !pullRow.value?.busy && !pull.pulling) { pull.forget(); row.forget(); }
    const soon = livePoolStarted() && took.current < QUICK_MS ? setTimeout(() => { void prepare().catch(() => { /* no pool */ }); }, 250) : undefined;
    return () => { stop(); clearTimeout(soon); if (wait) clearTimeout(wait); pull.reset(ref.current.others); };
  }, [p.on, p.controller.revision]);

  // a face can be selected without the pointer having rested on it, and a finger never does: selecting one puts the arrow on it (a finger's stays there)
  const picked = p.store.selection.value;
  useEffect(() => {
    // the one face selected now, if that is what is selected: asked again after the build, the selection may have moved on
    const face = (): string | null => {
      const now = ref.current.store.selection.value;
      return now.length === 1 && ref.current.controller.bodyFaces()?.faceIds.includes(now[0]) ? now[0] : null;
    };
    if (!p.on) return;
    if (!face() || !ref.current.viewport()?.live.possible) { if (coarse() && pull.state) pull.pin(null); return; }
    void prepare().then((r) => {
      if (!r || !ref.current.on) return;
      const now = face(), f = now && r.body.faces.some((x) => x.id === now && x.planar) ? now : null;
      if (coarse()) pull.pin(f); else if (f) pull.hover(f);
    }, () => { /* no pool */ });
  }, [p.on, picked]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && pull.callOff()) { e.preventDefault(); e.stopPropagation(); return; }
      const s = pull.state, a = document.activeElement;
      if (e.key !== 'Tab' || !s || s.plans.length < 2 || !(pull.pulling || !a || a === document.body || a.tagName === 'CANVAS')) return;
      e.preventDefault(); e.stopPropagation();
      pull.next(e.shiftKey ? -1 : 1);
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);

  const hint = <PullHint />;
  const meanings = <>{p.on ? <PullRow row={row} /> : null}<PullChoice pull={pull} /><PullMeanings pull={pull} /></>;
  const meter = p.meter ? <PullMeter /> : null;
  return { hint, meanings, meter, pull };
}
