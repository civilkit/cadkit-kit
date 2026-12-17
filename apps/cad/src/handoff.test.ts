import { describe, it, expect, vi } from 'vitest';
import { handoffName, installHandoff, isAllowedOrigin, parseHandoff, HANDOFF_ORIGINS, MAX_HANDOFF_BYTES, type HandoffEnv } from './handoff';

const msg = (over: Record<string, unknown> = {}) => ({ type: 'civilkit-open-py', name: 'xyz_stage.py', source: 'import sand3d as s3d\n', ...over });

const setup = (over: Partial<HandoffEnv> = {}) => {
  let fn: ((e: MessageEvent) => void) | null = null;
  const opener = { postMessage: vi.fn() };
  const asked: { name: string; origin: string }[] = []; const runs: Array<() => void> = []; const opened: File[][] = [];
  const env: HandoffEnv = {
    win: { addEventListener: (_t, f) => { fn = f; }, removeEventListener: () => { fn = null; } },
    opener, selfHostname: 'localhost', open: (f) => { opened.push(f); },
    ask: (i, run) => { asked.push(i); runs.push(run); }, ...over,
  };
  const off = installHandoff(env);
  const send = (data: unknown, o: { source?: unknown; origin?: string } = {}) => fn?.({ data, source: 'source' in o ? o.source : opener, origin: o.origin ?? 'http://localhost:5212' } as unknown as MessageEvent);
  return { off, opener, asked, runs, opened, send, listening: () => fn !== null };
};

describe('hand-off origins', () => {
  it('a listed origin is allowed anywhere; loopback only on a loopback app', () => {
    expect(isAllowedOrigin('https://demo.example.org', 'app.example.com', ['https://demo.example.org'])).toBe(true);
    expect(isAllowedOrigin('https://demo.example.org/path', 'app.example.com', ['https://demo.example.org'])).toBe(true);
    expect(isAllowedOrigin('http://localhost:5212', 'localhost', [])).toBe(true);
    expect(isAllowedOrigin('http://localhost:5212', 'app.example.com', [])).toBe(false);
    expect(isAllowedOrigin('https://evil.example.net', 'localhost', ['https://demo.example.org'])).toBe(false);
    expect(isAllowedOrigin('null', 'localhost', [])).toBe(false);
  });
});

describe('hand-off message', () => {
  it('the published list is exact: civilkit.io and the organisation Pages, not other github.io sites', () => {
    expect(isAllowedOrigin('https://civilkit.io', 'civilkit.io')).toBe(true);
    expect(isAllowedOrigin('https://civilkit.github.io', 'civilkit.io')).toBe(true);
    expect(isAllowedOrigin('https://someone-else.github.io', 'civilkit.io')).toBe(false);
    expect(isAllowedOrigin('https://civilkit.io.evil.example', 'civilkit.io')).toBe(false);
    expect(isAllowedOrigin('http://civilkit.io', 'civilkit.io')).toBe(false);
    expect(HANDOFF_ORIGINS.every((o) => o.startsWith('https://') && !o.includes('*'))).toBe(true);
  });
  it('cleans the name and always ends in .py', () => {
    expect(handoffName('../../etc/passwd')).toBe('passwd.py');
    expect(handoffName('my part (1).PY')).toBe('my_part_1_.py');
    expect(handoffName('')).toBe('program.py');
  });
  it('accepts a program, refuses anything else', () => {
    expect(parseHandoff(msg())).toEqual({ name: 'xyz_stage.py', source: 'import sand3d as s3d\n' });
    expect(parseHandoff(msg({ type: 'other' }))).toBeNull();
    expect(parseHandoff(msg({ source: '   ' }))).toBeNull();
    expect(parseHandoff(msg({ source: 'x'.repeat(MAX_HANDOFF_BYTES + 1) }))).toBeNull();
    expect(parseHandoff(msg({ name: 5 }))).toBeNull();
    expect(parseHandoff(null)).toBeNull();
  });
});

describe('hand-off listener', () => {
  it('does nothing without an opener', () => { expect(setup({ opener: null }).off).toBeNull(); });
  it('tells the opener it is ready', () => { expect(setup().opener.postMessage).toHaveBeenCalledWith({ type: 'civilkit-ready' }, '*'); });
  it('asks first and imports only when the user says so', () => {
    const s = setup(); s.send(msg());
    expect(s.asked).toEqual([{ name: 'xyz_stage.py', origin: 'http://localhost:5212' }]);
    expect(s.opened).toEqual([]);
    s.runs[0]();
    expect(s.opened[0][0].name).toBe('xyz_stage.py');
  });
  it('acknowledges, and asks once for a retried message', () => {
    const s = setup(); s.send(msg()); s.send(msg()); s.send(msg());
    expect(s.asked.length).toBe(1);
    expect(s.opener.postMessage).toHaveBeenCalledWith({ type: 'civilkit-ack' }, 'http://localhost:5212');
  });
  it('ignores a message from another window or an origin that is not allowed', () => {
    const s = setup(); s.send(msg(), { source: {} }); s.send(msg(), { origin: 'https://evil.example.net' });
    expect(s.asked).toEqual([]);
  });
  it('can be removed', () => { const s = setup(); s.off?.(); expect(s.listening()).toBe(false); });
});
