// The stress panel's marks over the view: a hatched foot on each held face, an arrow with its value on each loaded face, and the peak.
// Screen-space, so they read the same at any zoom. Moved straight on the elements after each viewport frame.
import type { JSX } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { arrowOnScreen, visibleFrom, type Mark, type Point } from './feaMarks';

export interface MarkView {
  /** client pixels, and whether a face looking along `normal` there is towards the camera; null when off screen */
  project(at: readonly number[], normal?: readonly number[]): { x: number; y: number; facing: boolean } | null;
  onFrame(fn: () => void): () => void;
}

const FOOT = 'M0 0 L-12 17 L12 17 Z M-12 17 l-5 7 M-4 17 l-5 7 M4 17 l-5 7 M12 17 l-5 7';

export function FeaMarks(p: { marks: Mark[]; view: MarkView; /** a length in the model, to find a direction on screen */ size: number }): JSX.Element | null {
  const root = useRef<SVGSVGElement>(null);
  // a large face repeats its symbol; the value is said once
  const all = p.marks.flatMap((m): Mark[] => {
    if (m.kind === 'support') return [m, ...(m.more ?? []).map((at, i): Mark => ({ ...m, at, key: `${m.key}:${i}`, more: [] }))];
    if (m.kind === 'load') return [m, ...(m.more ?? []).map((at, i): Mark => ({ ...m, at, key: `${m.key}:${i}`, more: [], label: '' }))];
    return [m];
  });
  const now = useRef({ ...p, marks: all }); now.current = { ...p, marks: all };
  const place = (): void => {
    const svg = root.current;
    if (!svg) return;
    const box = svg.getBoundingClientRect();
    const { marks, view, size } = now.current;
    const groups = svg.querySelectorAll<SVGGElement>('[data-mark]');
    marks.forEach((m, i) => {
      const g = groups[i];
      if (!g) return;
      const here = view.project(m.at, m.kind === 'peak' || m.kind === 'min' ? undefined : m.normal);
      if (!here) { g.style.display = 'none'; return; }
      g.style.display = '';
      g.classList.toggle('behind', m.kind === 'peak' || m.kind === 'min' ? !visibleFrom(m.around ?? [], (n) => !!view.project(m.at, n)?.facing) : !here.facing);
      const at: Point = { x: here.x - box.left, y: here.y - box.top };
      const towards = (d: readonly number[]): Point => {
        const q = view.project([0, 1, 2].map((k) => m.at[k]! + d[k]! * size * 0.05));
        return q ? { x: q.x - box.left, y: q.y - box.top } : at;
      };
      if (m.kind === 'support') {
        const q = towards(m.normal), angle = Math.atan2(q.y - at.y, q.x - at.x) * 180 / Math.PI - 90;
        g.setAttribute('transform', `translate(${at.x} ${at.y})`);
        g.querySelector("path")!.setAttribute('transform', `rotate(${Number.isFinite(angle) ? angle : 0})`);
      } else if (m.kind === 'load') {
        // the pixels this length covers side on, from the three axes (exact without perspective)
        const sideOn = Math.sqrt([[1, 0, 0], [0, 1, 0], [0, 0, 1]].reduce((sum, axis) => { const q = towards(axis); return sum + (q.x - at.x) ** 2 + (q.y - at.y) ** 2; }, 0) / 2);
        const a = arrowOnScreen(at, towards(m.dir), m.push, sideOn, m.length);
        const line = g.querySelector('line')!, head = g.querySelector('.fea-head')!, dot = g.querySelector('.fea-endon')!;
        const tail = a.endOn ? at : m.push ? a.from : a.to;
        line.style.display = a.endOn ? 'none' : '';
        // seen end on: a ring with a dot when it comes towards the viewer, with a cross when it goes away
        const towardsViewer = a.endOn && !!view.project(m.at, m.dir)?.facing;
        dot.setAttribute('display', a.endOn ? 'inline' : 'none');
        dot.setAttribute('transform', `translate(${at.x} ${at.y})`);
        dot.querySelector('.fea-in')!.setAttribute('display', towardsViewer ? 'none' : 'inline');
        dot.querySelector('.fea-out')!.setAttribute('display', towardsViewer ? 'inline' : 'none');
        line.setAttribute('x1', String(a.from.x)); line.setAttribute('y1', String(a.from.y)); line.setAttribute('x2', String(a.to.x)); line.setAttribute('y2', String(a.to.y));
        const turn = Math.atan2(a.to.y - a.from.y, a.to.x - a.from.x) * 180 / Math.PI;
        head.setAttribute('transform', a.endOn ? 'scale(0)' : `translate(${a.to.x} ${a.to.y}) rotate(${turn})`);
        // another load on the same face is drawn beside the first
        const length = Math.hypot(a.to.x - a.from.x, a.to.y - a.from.y);
        const aside = length ? { x: -(a.to.y - a.from.y) / length, y: (a.to.x - a.from.x) / length } : { x: 1, y: 0 };
        g.setAttribute('transform', `translate(${aside.x * m.nth * 26} ${aside.y * m.nth * 26})`);
        const text = g.querySelector('text');
        if (!text) return;
        // end on, each label sits centred above its own symbol, stacked, so none lies over a neighbour's
        text.setAttribute('x', String(tail.x + (a.endOn ? 0 : 8))); text.setAttribute('y', String(tail.y - (a.endOn ? 13 : 6) - m.nth * 15));
        text.setAttribute('text-anchor', a.endOn ? 'middle' : 'start');
      } else {
        g.setAttribute('transform', `translate(${at.x} ${at.y})`);
        // by the right edge the value goes to the left of its mark, not off the view
        const value = g.querySelector('text'), left = box.width - at.x < 180; // the value and the view's right rail
        value?.setAttribute('x', left ? '-10' : '10'); value?.setAttribute('text-anchor', left ? 'end' : 'start');
      }
    });
  };
  useLayoutEffect(place);
  useEffect(() => p.view.onFrame(place), []);
  if (!all.length) return null;
  return (
    <svg class="fea-marks" ref={root} aria-hidden="true">
      {all.map((m) => m.kind === 'support' ? (
        <g key={m.key} data-mark="support" class="fea-mark-support"><path d={FOOT} /><circle r="3" /></g>
      ) : m.kind === 'load' ? (
        <g key={m.key} data-mark="load" class="fea-mark-load"><line /><path class="fea-head" d="M0 0 L-11 -5 L-11 5 Z" /><g class="fea-endon" display="none"><circle r="9" /><circle class="fea-out" r="3" /><path class="fea-in" d="M-6 -6 L6 6 M-6 6 L6 -6" /></g>{m.label ? <text>{m.label}</text> : null}</g>
      ) : (
        <g key={m.key} data-mark={m.kind} class="fea-mark-peak"><circle r="5" /><text x="10" y="-8">{m.label}</text></g>
      ))}
    </svg>
  );
}
