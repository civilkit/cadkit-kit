import { afterEach, describe, expect, it, vi } from 'vitest';
import { Profiler, clockText, importLine, noteKernelProgress, profileLine, progress, progressFraction, progressText, recipeStamp, rememberBuild, startProgress, typicalBuild } from './regenProfile';

const t = (k: string, p?: Record<string, string | number>) => `${k}${p ? JSON.stringify(p) : ''}`;

describe('Profiler', () => {
  it('adds up a phase that runs twice and times async work', async () => {
    const p = new Profiler('edit', 12);
    p.add('report', 100); p.add('report', 50);
    await p.time('kernel', async () => { await new Promise((r) => setTimeout(r, 15)); });
    const r = p.finish();
    expect(r.features).toBe(12);
    expect(r.phases.find((x) => x.phase === 'report')?.ms).toBe(150);
    expect(r.phases.find((x) => x.phase === 'kernel')!.ms).toBeGreaterThanOrEqual(10);
    expect(r.totalMs).toBeGreaterThanOrEqual(10);
  });
  it('records a phase that throws', async () => {
    const p = new Profiler('load', 1);
    await expect(p.time('kernel', async () => { throw new Error('x'); })).rejects.toThrow('x');
    expect(p.finish().phases.map((x) => x.phase)).toEqual(['kernel']);
  });
});

describe('profileLine', () => {
  it('lists the slowest phase first and drops the negligible ones', () => {
    const line = profileLine(t, { kind: 'load', features: 480, totalMs: 14200, at: 0, phases: [{ phase: 'view', ms: 2400 }, { phase: 'kernel', ms: 11000 }, { phase: 'fonts', ms: 10 }] });
    expect(line).toContain('app.profile.load');
    expect(line).toContain('"count":480');
    expect(line).toContain('"total":"14.2"');
    expect(line.indexOf('kernel')).toBeLessThan(line.indexOf('view'));
    expect(line).not.toContain('fonts 0.0');
  });
});

describe('progress line', () => {
  afterEach(() => { vi.useRealTimers(); progress.value = null; });
  it('appears only after the delay, counts, and goes away at the end', () => {
    vi.useFakeTimers();
    let now = 0;
    const h = startProgress(480, 'kernel', 800, () => now);
    expect(progress.value).toBeNull();
    now = 900; vi.advanceTimersByTime(900);
    expect(progress.value).toMatchObject({ phase: 'kernel', total: 480, done: 0 });
    now = 1200;   // counts are shown at most four times a second
    h.count(120);
    expect(progress.value?.done).toBe(120);
    now = 14200; vi.advanceTimersByTime(600);
    expect(progressText(t, progress.value!)).toContain('"clock":"0:14"');
    h.end();
    expect(progress.value).toBeNull();
  });
  it('a quick job never shows the line', () => {
    vi.useFakeTimers();
    const h = startProgress(5, 'kernel', 800, () => 0);
    h.phase('view'); h.end();
    vi.advanceTimersByTime(2000);
    expect(progress.value).toBeNull();
  });
  it('without a count it shows only the total', () => {
    expect(progressText(t, { phase: 'kernel', done: 0, total: 9, startedAt: 0, elapsedMs: 1000 })).toContain('app.progress.total');
  });
});

describe('the longer progress line', () => {
  afterEach(() => { vi.useRealTimers(); progress.value = null; localStorage.clear(); });
  const st = (o: Partial<Parameters<typeof progressText>[1]> = {}) => ({ phase: 'kernel', done: 0, total: 9, startedAt: 0, elapsedMs: 1000, ...o });
  it('clock text is m:ss, and h:mm:ss past an hour', () => {
    expect([0, 7400, 134000, 3723000].map(clockText)).toEqual(['0:00', '0:07', '2:14', '1:02:03']);
  });
  it('the bar is the count when there is one, the share of the last time otherwise, never full by time, and null when nothing is known', () => {
    expect(progressFraction(st({ done: 3, total: 12 }))).toBe(0.25);
    expect(progressFraction(st({ typicalMs: 10000, elapsedMs: 5000 }))).toBe(0.5);
    expect(progressFraction(st({ typicalMs: 10000, elapsedMs: 9900 }))).toBe(0.97);
    expect(progressFraction(st({ typicalMs: 10000, elapsedMs: 50000 }))).toBeNull();   // past the estimate: moving, never pinned
    expect(progressFraction(st())).toBeNull();
  });
  it('says about how long it usually takes, the feature running, and still building after 30 s of silence', () => {
    const real = (k: string, v?: Record<string, string | number>) => ({ 'app.profile.phase.kernel': 'kernel', 'app.progress.about': ' of about {typical}', 'app.progress.total': '{phase}: {total} features ({clock}{about})', 'app.progress.named': '{phase}: {done} / {total}: {name} ({clock}{about})', 'app.progress.counted': '{phase}: {done} / {total} features ({clock}{about})', 'app.progress.still': 'Still building ({clock}{about})' } as Record<string, string>)[k]!.replace(/\{(\w+)\}/g, (_m, n: string) => String(v?.[n] ?? ''));
    expect(progressText(real, st({ elapsedMs: 134000 - 120000 + 0, typicalMs: 540000 }))).toBe('kernel: 9 features (0:14 of about 9:00)');
    expect(progressText(real, st({ done: 4, name: 'Upright L', elapsedMs: 5000 }))).toBe('kernel: 4 / 9: Upright L (0:05)');
    expect(progressText(real, st({ elapsedMs: 31000 }))).toBe('Still building (0:31)');
    expect(progressText(real, st({ done: 2, elapsedMs: 99000 }))).toBe('kernel: 2 / 9 features (1:39)');
  });
  it('counts that come faster than four a second are not all drawn (the half-second tick catches up)', () => {
    vi.useFakeTimers();
    let now = 0;
    const h = startProgress(100, 'kernel', 0, () => now);
    vi.advanceTimersByTime(10);
    now = 300; h.count(10);
    now = 350; h.count(11);
    expect(progress.value?.done).toBe(10);
    now = 700; vi.advanceTimersByTime(500);
    expect(progress.value?.done).toBe(11);
    h.end();
  });
  it('the first count and the one that reaches the total are drawn at once; a count between is flushed by the trailing timer', () => {
    vi.useFakeTimers();
    let now = 0;
    const h = startProgress(100, 'kernel', 0, () => now);
    vi.advanceTimersByTime(10);
    h.count(1);
    expect(progress.value?.done).toBe(1);
    now = 50; h.count(40);
    expect(progress.value?.done).toBe(1);
    now = 100; h.count(100);
    expect(progress.value?.done).toBe(100);
    h.end();
  });
  it('a kernel counter moves the running line, with the feature name', () => {
    vi.useFakeTimers();
    let now = 0;
    const h = startProgress(100, 'kernel', 0, () => now, 60000, true);
    vi.advanceTimersByTime(10);
    now = 300;
    noteKernelProgress(40, 100, 'Bearing housing L');
    expect(progress.value).toMatchObject({ done: 40, total: 100, name: 'Bearing housing L', typicalMs: 60000 });
    h.end();
    noteKernelProgress(41);   // no job: nothing happens
    expect(progress.value).toBeNull();
  });
  it('remembers a long build per recipe, falls back to the part name, ignores short ones', () => {
    const a = recipeStamp([{ id: 'F1', type: 'box' }]), b = recipeStamp([{ id: 'F1', type: 'box' }, { id: 'F2' }]);
    expect(a).toBe(recipeStamp([{ id: 'F1', type: 'box' }]));
    expect(a).not.toBe(b);
    rememberBuild(a, 'Susp', 555000);
    rememberBuild(b, 'Quick', 900);
    expect(typicalBuild(a, 'Susp')).toBe(555000);
    expect(typicalBuild(b, 'Quick')).toBeUndefined();
    expect(typicalBuild('other', 'Susp')).toBe(555000);   // the recipe was edited: the part's last time
    expect(typicalBuild('other', 'Unknown')).toBeUndefined();
  });
  it('the import line: reading counts the file, rebuilding counts the kernel when it reports, else is a bar by time or a moving one', () => {
    const imp = { name: 'a.sc', done: 40, total: 160 };
    expect(importLine(t, { ...imp, phase: 'reading' }, null)).toEqual({ label: 'files.solidcraft.reading{"name":"a.sc","done":40,"total":160}', fraction: 0.25 });
    expect(importLine(t, { name: 'a.sc', done: 0, total: 0, phase: 'reading' }, null).fraction).toBeNull();
    expect(importLine(t, { ...imp, phase: 'building' }, null)).toEqual({ label: 'files.solidcraft.building{"name":"a.sc"}', fraction: null });
    expect(importLine(t, { ...imp, phase: 'building' }, st({ typicalMs: 10000, elapsedMs: 5000 })).fraction).toBe(0.5);
    const k = importLine(t, { ...imp, phase: 'building' }, st({ done: 3, total: 12, name: 'Upright' }));
    expect(k.label).toContain('rebuildingNamed'); expect(k.fraction).toBe(0.25);
    expect(importLine(t, { ...imp, phase: 'building' }, st({ done: 3, total: 12 })).label).toContain('files.solidcraft.rebuilding{');
  });
  it('the SolidWorks import line names the kernel step (one clock, no count, no fake bar), then counts the rebuild when the kernel does', () => {
    const imp = { name: 'a.SLDPRT', done: 0, total: 0, phase: 'reading' as const };
    expect(importLine(t, { ...imp, sldprt: true }, null)).toEqual({ label: 'files.sldprt.reading{"name":"a.SLDPRT"}', fraction: null });
    expect(importLine(t, { ...imp, sldprt: 'history' }, null).label).toContain('files.sldprt.history.stage');
    expect(importLine(t, { ...imp, sldprt: 'checking' }, null).label).toContain('files.sldprt.checking');
    expect(importLine(t, { ...imp, sldprt: 'body' }, null).label).toContain('files.sldprt.body');
    expect(importLine(t, { ...imp, phase: 'building', sldprt: true }, null)).toEqual({ label: 'files.sldprt.building{"name":"a.SLDPRT"}', fraction: null });
    const k = importLine(t, { ...imp, phase: 'building', sldprt: true }, st({ done: 3, total: 12, name: 'Boss-Extrude1' }));
    expect(k.label).toContain('files.sldprt.rebuildingNamed'); expect(k.fraction).toBe(0.25);
    expect(importLine(t, { ...imp, phase: 'building', sldprt: true }, st({ done: 3, total: 12, quietMs: 20000 })).label).toContain('app.progress.quiet');
  });
  it('the FreeCAD import line names its step, then counts the rebuild', () => {
    const imp = { name: 'a.FCStd', done: 0, total: 0, phase: 'reading' as const };
    for (const [stage, key] of [[true, 'reading'], ['history', 'history'], ['checking', 'checking'], ['solid', 'solid']] as const) expect(importLine(t, { ...imp, freecad: stage }, null)).toEqual({ label: `files.fcstd.${key}{"name":"a.FCStd"}`, fraction: null });
    expect(importLine(t, { ...imp, phase: 'building', freecad: true }, st({ done: 3, total: 12, name: 'Pad' })).fraction).toBe(0.25);
  });
  it('the import line says so when the count has stood still for the quiet time, in reading and in rebuilding', () => {
    const imp = { name: 'a.sc', done: 40, total: 160 };
    expect(importLine(t, { ...imp, phase: 'reading' }, st({ done: 40, total: 160, quietMs: 20000 })).label).toContain('app.progress.quiet{"ago":"0:20"}');
    expect(importLine(t, { ...imp, phase: 'building' }, st({ done: 3, total: 12, quietMs: 20000 })).label).toContain('app.progress.quiet');
    expect(importLine(t, { ...imp, phase: 'reading' }, st({ done: 40, total: 160, quietMs: 3000 })).label).not.toContain('app.progress.quiet');
  });
  it('past the estimate the line drops "of about" and says it takes longer; a count that stopped moving says when it last did', () => {
    const real = (k: string, v?: Record<string, string | number>) => ({ 'app.profile.phase.kernel': 'kernel', 'app.progress.about': ' of about {typical}', 'app.progress.over': ', taking longer than expected', 'app.progress.quiet': ', last feature finished {ago} ago', 'app.progress.counted': '{phase}: {done} / {total} features ({clock}{about})', 'app.progress.still': 'Still building ({clock}{about})', 'app.progress.total': '{phase}: {total} features ({clock}{about})' } as Record<string, string>)[k]!.replace(/\{(\w+)\}/g, (_m, n) => String(v?.[n] ?? ''));
    expect(progressText(real, st({ elapsedMs: 916000, typicalMs: 339000 }))).toBe('Still building (15:16, taking longer than expected)');
    expect(progressText(real, st({ done: 3, total: 9, elapsedMs: 100000, typicalMs: 339000, quietMs: 42000 }))).toBe('kernel: 3 / 9 features (1:40 of about 5:39, last feature finished 0:42 ago)');
    expect(progressText(real, st({ done: 3, total: 9, elapsedMs: 100000, quietMs: 3000 }))).toBe('kernel: 3 / 9 features (1:40)');
  });
  it('only a line made to take kernel events is moved by them (an import reading line is not)', () => {
    vi.useFakeTimers();
    const r = startProgress(100, 'reading', 0, () => 0);
    vi.advanceTimersByTime(5);
    noteKernelProgress(1, 2, 'x');
    expect(progress.value!.done).toBe(0);
    r.end();
  });
  it('stored build times that are not numbers are ignored, not trusted', () => {
    localStorage.setItem('cad.buildTimes', JSON.stringify({ a: { ms: 'x', name: 'P', at: 1, recent: 'oops' }, b: { ms: 90000, name: 'P', at: 2, recent: [null, 'z', 80000, -5] }, c: null }));
    expect(typicalBuild('a', 'Q')).toBeUndefined();
    expect(typicalBuild('b', 'Q')).toBe(80000);
    expect(typicalBuild('zz', 'P')).toBe(80000);   // the name fallback skips the broken entry
    expect(() => rememberBuild('a', 'P', 60000)).not.toThrow();
    expect(typicalBuild('a', 'P')).toBe(60000);
  });
  it('the heartbeat: quietMs counts from the last time the count moved', () => {
    vi.useFakeTimers();
    let n = 0; const h = startProgress(9, 'kernel', 0, () => n);
    n = 1000; h.count(2, 9); n = 21000; vi.advanceTimersByTime(600);
    expect(progress.value!.quietMs).toBe(20000);
    n = 22000; h.count(3, 9);
    expect(progress.value!.quietMs).toBe(0);
    h.end();
  });
  it('the estimate is the median of the last few builds, not the last one', () => {
    rememberBuild('r', 'Susp', 544000); rememberBuild('r', 'Susp', 2047000); rememberBuild('r', 'Susp', 600000);
    expect(typicalBuild('r', 'Susp')).toBe(600000);
    rememberBuild('r', 'Susp', 620000);
    expect(typicalBuild('r', 'Susp')).toBe(610000);
    for (let i = 0; i < 6; i++) rememberBuild('r', 'Susp', 100000 + i);
    expect(typicalBuild('r', 'Susp')).toBe(100003);   // only the last five count
  });
});
