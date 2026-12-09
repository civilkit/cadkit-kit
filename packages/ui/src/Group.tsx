// A collapsible group of the left column (Origin, Features, Solids ...): a header of one height with a chevron, a title and a count on the right.
// Which groups are closed is remembered per browser (localStorage; without storage it just is not remembered).
import { useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { safeStorage } from '@kit/platform';
import { Icon } from './icons';

const KEY = 'cad.left.groups';
const load = (): Record<string, boolean> => { const v = safeStorage.getJson<Record<string, boolean>>(KEY, {}); return v && typeof v === 'object' ? v : {}; };
/** Whether a group is closed: the stored choice, else `dflt`. */
export const groupClosed = (id: string, dflt = false): boolean => load()[id] ?? dflt;
/** Remember a choice (a choice equal to the default is not stored). */
export function rememberGroup(id: string, closed: boolean, dflt = false): void {
  const all = load();
  if (closed === dflt) delete all[id]; else all[id] = closed;
  safeStorage.setJson(KEY, all);
}
/** The closed state of one group as component state, remembered on every toggle. */
export function useGroup(id: string, dflt = false): [boolean, () => void] {
  const [closed, set] = useState(() => groupClosed(id, dflt));
  return [closed, () => { const next = !closed; set(next); rememberGroup(id, next, dflt); }];
}

export function GroupHead(p: { id: string; title: string; count?: number | string; closed: boolean; onToggle(): void; class?: string }): JSX.Element {
  return (
    <div class={'lc-group' + (p.closed ? ' closed' : '') + (p.class ? ' ' + p.class : '')} data-group={p.id} role="button" tabIndex={0} aria-expanded={!p.closed}
      onClick={p.onToggle} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); p.onToggle(); } }}>
      <Icon name="chevron" size={12} class="lc-chev" />
      <span class="lc-group-title">{p.title}</span>
      {p.count !== undefined ? <span class="lc-group-count">{p.count}</span> : null}
    </div>
  );
}
