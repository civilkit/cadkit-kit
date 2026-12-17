// "Edit in CAD" hand-off: a web page that opened this app (window.opener) sends it a Sand3D / Python program, and the app imports it exactly as if the
// file had been dropped on the window (the same importer, so the result is a real B-rep with feature history and the script in the Script panel).
//
//   app -> opener   { type: 'civilkit-ready' }                       on start, so the page knows when to send
//   opener -> app   { type: 'civilkit-open-py', name, source }       the program text
//   app -> opener   { type: 'civilkit-ack' }                         once the user has been asked (the page stops retrying)
//
// Safety: the message is taken only from the window that opened this one, only from an allowed origin, only up to a size limit, and nothing is imported
// until the user presses Open in a notice that names the file and the site (a page can never open a file on its own).
import { isLoopbackHost } from './openHook';

/** Published pages allowed to send a program (exact origins, never a wildcard: any GitHub user can publish a github.io page, so only the CivilKit organisation's own Pages origin is listed).
 *  Loopback pages are also allowed on a loopback app. */
export const HANDOFF_ORIGINS: string[] = ['https://civilkit.io', 'https://civilkit.github.io'];

export const MAX_HANDOFF_BYTES = 2_000_000;

export interface HandoffMessage { type: 'civilkit-open-py'; name: string; source: string }

/** A page origin that may send a program: a listed one, or a loopback one when this app is itself on a loopback host. */
export function isAllowedOrigin(origin: string, selfHostname: string, listed: readonly string[] = HANDOFF_ORIGINS): boolean {
  try {
    const u = new URL(origin);
    if (listed.includes(u.origin)) return true;
    return isLoopbackHost(selfHostname) && isLoopbackHost(u.hostname);
  } catch { return false; }
}

/** The file name to open it under: the last path part, letters, digits, dot, dash and underscore only, always ending in .py. */
export function handoffName(name: string): string {
  const base = (name.split(/[\\/]/).pop() ?? '').replace(/[^\w.-]+/g, '_').replace(/^\.+/, '');
  const stem = base.replace(/\.py$/i, '') || 'program';
  return `${stem.slice(0, 80)}.py`;
}

/** The message as a program to open, or null when it is not one (wrong shape, empty, or too big). */
export function parseHandoff(data: unknown): { name: string; source: string } | null {
  if (!data || typeof data !== 'object') return null;
  const m = data as Partial<HandoffMessage>;
  if (m.type !== 'civilkit-open-py' || typeof m.source !== 'string' || typeof m.name !== 'string') return null;
  if (!m.source.trim() || m.source.length > MAX_HANDOFF_BYTES) return null;
  return { name: handoffName(m.name), source: m.source };
}

export interface HandoffEnv {
  win: { addEventListener(t: 'message', f: (e: MessageEvent) => void): void; removeEventListener(t: 'message', f: (e: MessageEvent) => void): void };
  /** the window that opened this one; none: nothing is installed */
  opener: { postMessage(m: unknown, target: string): void } | null;
  selfHostname: string;
  /** ask the user; run() imports the program */
  ask(info: { name: string; origin: string }, run: () => void): void;
  open(files: File[]): void | Promise<void>;
  allowed?: readonly string[];
}

/** Listens for a hand-off from the opening page. Returns a function that removes the listener, or null when there is no opener. */
export function installHandoff(env: HandoffEnv): (() => void) | null {
  const opener = env.opener;
  if (!opener) return null;
  let last = '';
  const on = (e: MessageEvent): void => {
    if (e.source !== opener || !isAllowedOrigin(e.origin, env.selfHostname, env.allowed)) return;
    const p = parseHandoff(e.data);
    if (!p) return;
    try { opener.postMessage({ type: 'civilkit-ack' }, e.origin); } catch { /* the page went away */ }
    const sig = `${p.name}\n${p.source.length}\n${p.source.slice(0, 200)}`;
    if (sig === last) return;   // the page retries until it sees the ack: ask once
    last = sig;
    env.ask({ name: p.name, origin: e.origin }, () => { void env.open([new File([p.source], p.name, { type: 'text/x-python' })]); });
  };
  env.win.addEventListener('message', on);
  try { opener.postMessage({ type: 'civilkit-ready' }, '*'); } catch { /* the page went away */ }
  return () => env.win.removeEventListener('message', on);
}
