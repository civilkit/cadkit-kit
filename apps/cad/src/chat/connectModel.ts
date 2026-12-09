// What the Chat tab shows while an agent is being connected: one view per state of the link, the status dot, and the small things
// this browser remembers (that a local service has been paired before, and which agent tab was last used). Pure, so it is tested without the page.
import type { LinkState } from '@kit/agent-link';
import { safeStorage } from '@kit/platform';

export type ConnectView =
  | 'notSetUp' | 'waiting' | 'connecting' | 'connected'
  | 'wrongCode' | 'tooMany' | 'expired' | 'noCode' | 'wrongOrigin' | 'unreachable' | 'lost' | 'notRunning';
export type Dot = 'grey' | 'amber' | 'green' | 'red';

const SEEN_KEY = 'cad.chat.seen', AGENT_KEY = 'cad.chat.agent';
/** Whether this browser has ever paired with a local service: the one-time setup is then kept out of the way. */
export const serviceSeen = (): boolean => safeStorage.get(SEEN_KEY) === '1';
export const markServiceSeen = (): void => { safeStorage.set(SEEN_KEY, '1'); };
export const forgetServiceSeen = (): void => { safeStorage.remove(SEEN_KEY); };

export const AGENTS = ['claude', 'codex', 'other', 'terminal'] as const;
export type Agent = typeof AGENTS[number];
export const lastAgent = (): Agent => { const v = safeStorage.get(AGENT_KEY); return (AGENTS as readonly string[]).includes(v ?? '') ? v as Agent : 'claude'; };
export const rememberAgent = (a: Agent): void => { safeStorage.set(AGENT_KEY, a); };

/** The error the last pairing attempt ended with: the code the service (or the client) gave, and the service's hint when it sent one. */
export interface LinkError { code: string; hint?: string }

/** Which body the panel shows. `ever`: a service has been paired in this browser before. `lostLong`: the link was lost more than LOST_MS ago and nothing came back. */
export const LOST_MS = 35_000;
export function connectView(s: LinkState, ever: boolean, err?: LinkError | null, lostLong = false): ConnectView {
  if (s.state === 'connected') return 'connected';
  if (s.state === 'connecting') return 'connecting';
  if (s.state === 'off') return ever ? 'waiting' : 'notSetUp';
  switch (s.code) {
    case 'bad_code': return err?.hint && /too many/i.test(err.hint) ? 'tooMany' : 'wrongCode';
    case 'code_expired': return 'expired';
    case 'no_pairing': return 'noCode';
    case 'origin_not_allowed': return 'wrongOrigin';
    case 'lost': case 'session_ended': return lostLong ? 'notRunning' : 'lost';
    default: return 'unreachable';
  }
}

/** The dot on the Chat tab and in the panel header: grey ring (nothing yet), amber (waiting or connecting), green, red. */
export function chatDot(s: LinkState, ever = serviceSeen()): Dot {
  const v = connectView(s, ever);
  return v === 'connected' ? 'green' : v === 'connecting' || v === 'waiting' ? 'amber' : v === 'notSetUp' ? 'grey' : 'red';
}
