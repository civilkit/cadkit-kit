// A small profiler for loads and regenerations (where the time goes) and the one progress line shown in the Console drawer and on the busy overlay.
// Pure data and a signal: the Controller records phases, main.tsx shows the line, the notice at the end names the slowest phases.
import { signal } from '@preact/signals-core';

export interface PhaseTime { phase: string; ms: number }
export interface RegenProfile { kind: 'load' | 'edit' | 'rebuild'; totalMs: number; features: number; phases: PhaseTime[]; at: number }

/** Phases in the order the Controller runs them; the closing summary lists them slowest first. */
export type Phase = 'kernel' | 'fonts' | 'view' | 'report' | 'checks';

/** Collects the time of each named phase of one job (a phase that runs twice adds up). */
export class Profiler {
  private readonly t0 = performance.now();
  private readonly ms = new Map<string, number>();
  constructor(readonly kind: RegenProfile['kind'], readonly features: number) {}
  add(phase: string, ms: number): void { this.ms.set(phase, (this.ms.get(phase) ?? 0) + ms); }
  async time<T>(phase: string, f: () => Promise<T>): Promise<T> {
    const t = performance.now();
    try { return await f(); } finally { this.add(phase, performance.now() - t); }
  }
  finish(): RegenProfile {
    return { kind: this.kind, features: this.features, totalMs: performance.now() - this.t0, phases: [...this.ms].map(([phase, ms]) => ({ phase, ms })), at: Date.now() };
  }
}

type T = (key: string, params?: Record<string, string | number>) => string;
const secs = (ms: number) => (ms / 1000).toFixed(1);

/** Jobs shorter than this are not worth a console line. */
export const PROFILE_NOTE_MS = 1500;

/** `Rebuilt 480 features in 14.2 s: kernel 11.0, view 2.4, report 0.8` (slowest first; phases under 0.05 s are left out). */
export function profileLine(t: T, p: RegenProfile): string {
  const parts = [...p.phases].filter((x) => x.ms >= 50).sort((a, b) => b.ms - a.ms).map((x) => `${t(`app.profile.phase.${x.phase}`)} ${secs(x.ms)}`);
  return t(`app.profile.${p.kind}`, { count: p.features, total: secs(p.totalMs), phases: parts.join(', ') || '-' });
}

/** The most recent job, for the status line and for tools (the MCP reads it). */
export const lastProfile = signal<RegenProfile | null>(null);

// ---- the live progress line ----
export interface ProgressState { phase: string; done: number; total: number; startedAt: number; elapsedMs: number; /** the feature running now, when the kernel says */ name?: string; /** about how long builds of this recipe take (the median of the last few) */ typicalMs?: number; /** ms since the count last moved (the kernel's last sign of life) */ quietMs?: number }
/** Set while a long job runs; null otherwise. One line, updated in place (the console never grows by it). */
export const progress = signal<ProgressState | null>(null);

/** A silent kernel for this long is said to be still working. */
export const STILL_MS = 30000;

/** `2:14`, `0:07`, `1:02:03`. */
export function clockText(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${two(m)}:${two(r)}` : `${m}:${two(r)}`;
}

/** How far along the bar is: the feature count when there is one, else the share of the last build time (never full: it may take longer), else null (a moving bar). */
export function progressFraction(p: ProgressState): number | null {
  if (p.done > 0 && p.total > 0) return Math.min(1, p.done / p.total);
  if (p.typicalMs && p.typicalMs > 0 && p.elapsedMs < p.typicalMs) return Math.min(0.97, p.elapsedMs / p.typicalMs);
  return null;   // no count and no estimate, or past the estimate: a moving bar says "working" without claiming a share
}

/** Past the usual time of this recipe: the estimate is dropped and the line says so. */
export const overrun = (p: ProgressState): boolean => !!p.typicalMs && p.elapsedMs > p.typicalMs;
/** The kernel counts, but the count has not moved for this long. */
export const QUIET_MS = 15000;

/** `kernel: 120 / 480 features: Upright L (2:14 of about 9:00)`; without a count `kernel: 480 features (2:14)`; a long silence says `Still building (...)`. */
export function progressText(t: T, p: ProgressState): string {
  const phase = t(`app.profile.phase.${p.phase}`);
  const clock = clockText(p.elapsedMs);
  const about = (overrun(p) ? t('app.progress.over') : p.typicalMs ? t('app.progress.about', { typical: clockText(p.typicalMs) }) : '')
    + (p.done > 0 && (p.quietMs ?? 0) >= QUIET_MS ? t('app.progress.quiet', { ago: clockText(p.quietMs!) }) : '');
  if (p.done > 0) return p.name ? t('app.progress.named', { phase, done: p.done, total: p.total, name: p.name, clock, about }) : t('app.progress.counted', { phase, done: p.done, total: p.total, clock, about });
  if (p.elapsedMs >= STILL_MS && p.phase === 'kernel') return t('app.progress.still', { clock, about });
  return t('app.progress.total', { phase, total: p.total, clock, about });
}

/** The one line and bar of a SolidCraft import: it reads the file feature by feature, then the kernel rebuilds the part (counted when the kernel reports it, else a bar by the last build time or a moving one). The clock is the overlay's, over both steps. */
export type SldprtStage = 'reading' | 'history' | 'checking' | 'body';
export type FcstdStage = 'reading' | 'history' | 'checking' | 'solid';
export function importLine(t: T, imp: { name: string; done: number; total: number; phase?: 'reading' | 'building'; /** a SolidWorks import: what the kernel is doing in its steps (it reports no count there) */ sldprt?: SldprtStage | true; freecad?: FcstdStage | true }, p: ProgressState | null): { label: string; fraction: number | null } {
  if (imp.freecad && imp.phase !== 'building') return { label: imp.freecad === 'history' ? t('files.fcstd.history', { name: imp.name }) : imp.freecad === 'checking' ? t('files.fcstd.checking', { name: imp.name }) : imp.freecad === 'solid' ? t('files.fcstd.solid', { name: imp.name }) : t('files.fcstd.reading', { name: imp.name }), fraction: null };
  if (imp.sldprt || imp.freecad) {
    const quiet0 = p && p.done > 0 && (p.quietMs ?? 0) >= QUIET_MS ? t('app.progress.quiet', { ago: clockText(p.quietMs!) }) : '';
    if (imp.phase !== 'building') return { label: (imp.sldprt === 'history' ? t('files.sldprt.history.stage', { name: imp.name }) : imp.sldprt === 'checking' ? t('files.sldprt.checking', { name: imp.name }) : imp.sldprt === 'body' ? t('files.sldprt.body', { name: imp.name }) : t('files.sldprt.reading', { name: imp.name })), fraction: null };
    if (p && p.done > 0 && p.total > 0) return { label: (p.name ? t('files.sldprt.rebuildingNamed', { name: imp.name, done: p.done, total: p.total, feature: p.name }) : t('files.sldprt.rebuilding', { name: imp.name, done: p.done, total: p.total })) + quiet0, fraction: progressFraction(p) };
    return { label: t('files.sldprt.building', { name: imp.name }), fraction: p ? progressFraction(p) : null };
  }
  // a count that has stood still for a while says so (the words of the kernel line), so a long step is not mistaken for a hang
  const quiet = p && p.done > 0 && (p.quietMs ?? 0) >= QUIET_MS ? t('app.progress.quiet', { ago: clockText(p.quietMs!) }) : '';
  if (imp.phase !== 'building') return { label: (imp.total ? t('files.solidcraft.reading', { name: imp.name, done: imp.done, total: imp.total }) : t('files.solidcraft.starting', { name: imp.name })) + quiet, fraction: imp.total ? Math.min(1, imp.done / imp.total) : null };
  if (p && p.done > 0 && p.total > 0) return { label: (p.name ? t('files.solidcraft.rebuildingNamed', { name: imp.name, done: p.done, total: p.total, feature: p.name }) : t('files.solidcraft.rebuilding', { name: imp.name, done: p.done, total: p.total })) + quiet, fraction: progressFraction(p) };
  return { label: t('files.solidcraft.building', { name: imp.name }), fraction: p ? progressFraction(p) : null };
}

type Handle = { phase(p: string): void; count(done: number, total?: number, name?: string): void; end(): void };
let active: Handle | null = null;
/** For a kernel that reports progress between features (a message from the worker): moves the running job's line. Does nothing when no job shows one. */
export function noteKernelProgress(done: number, total?: number, name?: string): void { active?.count(done, total, name); }

/** Starts the live line and refreshes its elapsed time twice a second until `end()`. It appears only after `delayMs`, so a quick edit never redraws the app for it.
 *  `phase()` and `count()` move it along; `typicalMs` is the time the last build of this recipe took; `feedKernel` makes it the line the kernel's progress events move. */
export function startProgress(total: number, phase: string, delayMs = 800, now: () => number = () => performance.now(), typicalMs?: number, feedKernel = false): Handle {
  const startedAt = now();
  let cur: ProgressState = { phase, done: 0, total, startedAt, elapsedMs: 0, ...(typicalMs ? { typicalMs } : {}) };
  let shown = false;
  let movedAt = startedAt;   // when the count last moved
  let pushedAt = -Infinity;
  let counted = false;   // a count has been drawn since the line appeared
  let trail: ReturnType<typeof setTimeout> | undefined;
  const push = () => { if (shown) { pushedAt = now(); if (trail) { clearTimeout(trail); trail = undefined; } progress.value = { ...cur, elapsedMs: now() - startedAt, quietMs: now() - movedAt }; } };
  const wait = setTimeout(() => { shown = true; push(); timer = setInterval(push, 500); }, delayMs);
  let timer: ReturnType<typeof setInterval> | undefined;
  const h: Handle = {
    phase(p) { cur = { ...cur, phase: p }; push(); },
    count(done, tot, name) { if (done !== cur.done) movedAt = now(); cur = { ...cur, done, total: tot ?? cur.total, ...(name ? { name } : {}) };
      // a count per feature would redraw the whole app that often: the line moves four times a second at most. The first count and the last one (done reaches the total) are always drawn at once; one between is drawn by a trailing flush, so the latest count is never lost
      if (!shown) return;
      if (!counted || (cur.total > 0 && cur.done >= cur.total) || now() - pushedAt >= 250) { counted = true; push(); }
      else if (!trail) trail = setTimeout(() => { trail = undefined; push(); }, 250);
    },
    end() { clearTimeout(wait); if (trail) clearTimeout(trail); if (timer) clearInterval(timer); if (shown) progress.value = null; shown = false; if (active === h) active = null; },
  };
  if (feedKernel) active = h;   // only the rebuilding line is moved by the kernel's events: an import's reading line, or a regen that no job owns, is not
  return h;
}

// ---- how long the last build of a recipe took (for "of about 9:00") ----
const TIMES_KEY = 'cad.buildTimes';
type Times = Record<string, { ms: number; name: string; at: number; /** the last few builds, newest last */ recent?: number[] }>;
const KEEP_RECENT = 5;
const median = (xs: number[]): number => { const a = [...xs].sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m]! : Math.round((a[m - 1]! + a[m]!) / 2); };
const goodMs = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x > 0;
/** Stored data is not trusted: a `recent` that is not a list of times falls back to the last time, and an entry with neither gives nothing. */
const typicalOf = (e: Times[string]): number | undefined => { const r = Array.isArray(e?.recent) ? e.recent.filter(goodMs) : []; return r.length ? median(r) : goodMs(e?.ms) ? e.ms : undefined; };
const readTimes = (): Times => { try { const j = JSON.parse(localStorage.getItem(TIMES_KEY) ?? '{}') as Times; return j && typeof j === 'object' ? Object.fromEntries(Object.entries(j).filter(([, e]) => e && typeof e === 'object' && typeof e.at === 'number')) : {}; } catch { return {}; } };
/** A cheap fingerprint of the recipe (FNV-1a over its JSON): the same document gives the same stamp. */
export function recipeStamp(features: unknown): string {
  const s = JSON.stringify(features) ?? '';
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return `${(h >>> 0).toString(36)}.${s.length.toString(36)}`;
}
/** Builds shorter than this are not remembered. */
export const REMEMBER_MS = 5000;
export function rememberBuild(stamp: string, name: string, ms: number): void {
  if (ms < REMEMBER_MS) return;
  try {
    const all = readTimes();
    all[stamp] = { ms: Math.round(ms), name, at: Date.now(), recent: [...(Array.isArray(all[stamp]?.recent) ? all[stamp]!.recent!.filter(goodMs) : goodMs(all[stamp]?.ms) ? [all[stamp]!.ms] : []), Math.round(ms)].slice(-KEEP_RECENT) };
    const keep = Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, 30);
    localStorage.setItem(TIMES_KEY, JSON.stringify(Object.fromEntries(keep)));
  } catch { /* no storage: no estimate next time */ }
}
/** The median of the last few build times of this recipe (load swings, so one build is not trusted), else of the latest build of a part with this name; undefined when unknown. */
export function typicalBuild(stamp: string, name: string): number | undefined {
  const all = readTimes();
  if (all[stamp]) { const v = typicalOf(all[stamp]!); if (v !== undefined) return v; }
  const same = Object.values(all).filter((x) => x && x.name === name && typicalOf(x) !== undefined).sort((a, b) => b.at - a.at)[0];
  return same ? typicalOf(same) : undefined;
}
