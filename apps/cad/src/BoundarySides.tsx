// Which side is which on the Boundary surface card: a row names the edge by its feature and lights it on hover, and the row's number sits on the edge in the view.
import { render, type JSX } from 'preact';
import { useContext, useEffect, useRef } from 'preact/hooks';
import type { PartDoc } from '@ck/part-model';
import { RefHoverContext } from '@kit/ui';
import { curveRefLabel } from './curveRules';
import { t } from './i18n';
import { slotName } from './boundarySlots';

type Wire = Record<string, unknown>;
/** The view as the card needs it: a world point in client pixels (null when off screen) and a call after every frame. */
export interface TagView { project(at: readonly number[]): { x: number; y: number } | null; onFrame(fn: () => void): () => void }

function sideName(doc: PartDoc | null | undefined, r: Wire): string {
  const face = r.kind === 'edge' && Array.isArray(r.faces) ? String(r.faces[0]) : '';
  const id = face.split('.')[0];
  const f = (doc?.features as unknown as Wire[] | undefined)?.find((x) => x.id === id);
  if (!f) return curveRefLabel(doc, r);
  return t('opt.boundary.edgeOf', { name: f.name ? String(f.name) : `${t('feature.' + String(f.type), undefined, String(f.type))} ${id}` });
}

export function SideName(p: { doc: PartDoc | null; r: Wire; i: number }): JSX.Element {
  const rh = useContext(RefHoverContext);
  const path = `boundaries.${p.i}`;
  return <span class="fedit-ref-text" data-path={path} tabIndex={0} onMouseEnter={() => rh?.hover?.(path, p.r)} onMouseLeave={() => rh?.hover?.(path, null)} onFocus={() => rh?.hover?.(path, p.r)} onBlur={() => rh?.hover?.(path, null)}>{sideName(p.doc, p.r) || t('opt.boundary.curve', { n: String(p.i + 1) })}</span>;
}

/** Drawn on the page body, not in the card: the card's glass would otherwise move `position: fixed` with it. Each filled row's name sits
 *  on its curve; `bad` marks the corner a refusal is about. */
export function SideTags(p: { refs: Array<Wire | null>; view?: TagView; bad?: number[] | null }): null {
  const host = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = document.body.appendChild(document.createElement('div'));
    host.current = el;
    return () => { render(null, el); el.remove(); };
  }, []);
  useEffect(() => {
    const view = p.view, el = host.current;
    if (!view || !el) return;
    const tag = (at: readonly number[], text: string, cls: string, key: string) => { const q = view.project(at); return q ? <span key={key} class={cls} style={{ left: Math.round(q.x) + 'px', top: Math.round(q.y) + 'px' }}>{text}</span> : null; };
    const draw = (): void => render(<>
      {p.refs.map((r, i) => (r && Array.isArray(r.at) ? tag(r.at as number[], slotName(i), 'boundary-tag', String(i)) : null))}
      {p.bad ? tag(p.bad, '!', 'boundary-tag bad', 'bad') : null}
    </>, el);
    draw();
    return view.onFrame(draw);
  }, [p.refs, p.view, p.bad]);
  return null;
}
