import { useEffect, useRef, useState } from 'preact/hooks';
import type { Command } from '@kit/ui';
import { t } from './i18n';
import { Icon } from '@kit/ui';
import { PIE_DEAD_ZONE, PIE_GAP, PIE_HUB, PIE_ICON_R, PIE_INNER, PIE_OUTER, clampCentre, onOpenKeyUp, pieById, pieSlots, sliceAt, slotPosition, stepSlice, wedgePath } from './pieMenu';
import { closePie, pieOpen, subscribePie } from './pieState';

/** The pie (marking) menu: a ring of commands at the pointer. Hold the pie key and flick towards a slice, then release; or tap the key and click a slice (Esc, or a click outside, closes it).
 *  Arrow keys move the highlight, Enter picks it, 1 to 8 pick a slice. Mounted once; opened through pieState. */
export function PieHost(p: { commands: () => Command[] }) {
  const [, tick] = useState(0);
  useEffect(() => subscribePie(() => tick((n) => n + 1)), []);
  const id = pieOpen();
  const def = id ? pieById(id) : undefined;
  const pointer = useRef({ x: 0, y: 0 });
  const lastKey = useRef<{ key: string; code: string; at: number } | null>(null);
  // always: where the pointer is, and which key was pressed last (the one that opens the pie, so its release is known)
  useEffect(() => {
    const move = (e: PointerEvent | MouseEvent) => { pointer.current = { x: e.clientX, y: e.clientY }; };
    const down = (e: KeyboardEvent) => { if (!e.repeat) lastKey.current = { key: e.key, code: e.code, at: performance.now() }; };
    addEventListener('pointermove', move, true); addEventListener('mousemove', move, true); addEventListener('keydown', down, true);
    return () => { removeEventListener('pointermove', move, true); removeEventListener('mousemove', move, true); removeEventListener('keydown', down, true); };
  }, []);
  if (!def) return null;
  return <PieRing key={def.id} def={def} commands={p.commands} origin={pointer.current} opener={lastKey.current && performance.now() - lastKey.current.at < 120 ? lastKey.current : null} />;
}

function PieRing(p: { def: NonNullable<ReturnType<typeof pieById>>; commands: () => Command[]; origin: { x: number; y: number }; opener: { key: string; code: string; at: number } | null }) {
  const slots = pieSlots(p.def, p.commands());
  const w = typeof innerWidth === 'number' && innerWidth > 0 ? innerWidth : 1280, h = typeof innerHeight === 'number' && innerHeight > 0 ? innerHeight : 800;
  const c = useRef(clampCentre(p.origin.x || w / 2, p.origin.y || h / 2, w, h)).current;
  const [hi, setHi] = useState(-1);
  const hiRef = useRef(-1);
  hiRef.current = hi;
  const opened = useRef(performance.now()).current;
  const holding = useRef(!!p.opener);   // opened by a key still down: its release decides
  const slotsRef = useRef(slots);
  slotsRef.current = slots;
  const pick = (i: number) => {
    const s = slotsRef.current[i];
    closePie();
    if (!s || !s.enabled) return;
    p.commands().find((x) => x.id === s.id)?.run();
  };
  useEffect(() => {
    const move = (e: PointerEvent | MouseEvent) => setHi(sliceAt(e.clientX - c.x, e.clientY - c.y, slotsRef.current.length, PIE_DEAD_ZONE));
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closePie(); return; }
      if (e.repeat && p.opener && (e.code === p.opener.code || e.key === p.opener.key)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      const n = slotsRef.current.length;
      if (e.key.startsWith('Arrow')) { e.preventDefault(); e.stopImmediatePropagation(); setHi(stepSlice(hiRef.current, e.key, n)); return; }
      if (e.key === 'Enter' && hiRef.current >= 0) { e.preventDefault(); e.stopImmediatePropagation(); pick(hiRef.current); return; }
      if (/^[1-8]$/.test(e.key) && +e.key <= n && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); e.stopImmediatePropagation(); pick(+e.key - 1); }
    };
    const up = (e: KeyboardEvent) => {
      if (!holding.current || !p.opener || !(e.code === p.opener.code || e.key.toLowerCase() === p.opener.key.toLowerCase())) return;
      holding.current = false;
      const s = slotsRef.current[hiRef.current];
      const out = onOpenKeyUp(hiRef.current, !!s?.enabled, performance.now() - opened);
      if (out === 'pick') pick(hiRef.current); else if (out === 'cancel') closePie();
    };
    addEventListener('pointermove', move, true); addEventListener('mousemove', move, true); addEventListener('keydown', key, true); addEventListener('keyup', up, true);
    return () => { removeEventListener('pointermove', move, true); removeEventListener('mousemove', move, true); removeEventListener('keydown', key, true); removeEventListener('keyup', up, true); };
  }, []);
  const cur = hi >= 0 ? slots[hi] : undefined;
  const lastCur = useRef<typeof cur>(undefined);
  if (cur) lastCur.current = cur;
  const shown = cur ?? lastCur.current;   // kept while the hub fades back to its title
  const n = slots.length, S = PIE_OUTER + 6;   // the ring's box: half-size
  const keysOf = (id: string) => p.commands().find((x) => x.id === id)?.keys;
  const wedges = slots.map((s) => wedgePath(s.index, n));
  return (
    <div class="pie-backdrop" data-testid="pie-backdrop" onPointerDown={(e) => { if (e.target === e.currentTarget) closePie(); }} onContextMenu={(e) => { e.preventDefault(); closePie(); }}>
      <div class="pie" role="menu" aria-label={t(p.def.title)} data-pie={p.def.id} style={{ left: c.x + 'px', top: c.y + 'px' }}>
        {/* one blurred disc, cut to the wedges and the hub by a mask, so the glass follows the shapes and the gaps stay clear */}
        <div class="pie-glass" style={{ width: S * 2 + 'px', height: S * 2 + 'px', ...maskOf(wedges, S, n) }} />
        <svg class="pie-art" width={S * 2} height={S * 2} viewBox={`${-S} ${-S} ${S * 2} ${S * 2}`} aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id="pie-fill" gradientUnits="userSpaceOnUse" x1={-S} y1={-S} x2={S} y2={S}><stop offset="0" class="pf0" /><stop offset="1" class="pf1" /></linearGradient>
            <linearGradient id="pie-rim" gradientUnits="userSpaceOnUse" x1={-S} y1={-S} x2={S} y2={S}><stop offset="0" class="pr0" /><stop offset=".5" class="pr1" /><stop offset="1" class="pr2" /></linearGradient>
          </defs>
          {wedges.map((d, i) => <path key={slots[i].id} d={d} class={'pie-wedge' + (hi === i ? ' hot' : '') + (slots[i].enabled ? '' : ' off')} />)}
          <circle class="pie-hubc" r={PIE_HUB} />
        </svg>
        {slots.map((s) => {
          const ic = slotPosition(s.index, n, PIE_ICON_R), nm = slotPosition(s.index, n, PIE_OUTER - 14);
          const full = s.enabled ? s.label : s.why ? `${s.label}. ${s.why}` : s.label;
          return (
            <button type="button" role="menuitem" key={s.id} class={'pie-item' + (hi === s.index ? ' hot' : '') + (s.enabled ? '' : ' off')} data-cmd={s.id} aria-label={full} aria-disabled={!s.enabled}
              style={{ left: -S + 'px', top: -S + 'px', width: S * 2 + 'px', height: S * 2 + 'px', clipPath: `path('${wedgePath(s.index, n, PIE_INNER, PIE_OUTER, PIE_GAP, S, S)}')` }}
              onPointerEnter={() => setHi(s.index)} onClick={(e) => { e.stopPropagation(); pick(s.index); }}>
              <span class="pie-ic" style={{ left: S + ic.x + 'px', top: S + ic.y + 'px' }}><Icon name={s.id} size={26} /></span>
              <i style={{ left: S + nm.x + 'px', top: S + nm.y + 'px' }}>{s.index + 1}</i>
            </button>
          );
        })}
        <div class="pie-hub" aria-live="polite" style={{ width: PIE_HUB * 2 + 'px', height: PIE_HUB * 2 + 'px' }}>
          <div class={'pie-hl pie-hl-def' + (cur ? ' gone' : '')} aria-hidden={cur ? 'true' : undefined}><b>{t(p.def.title)}</b><span>{t('pie.hint')}</span></div>
          <div class={'pie-hl pie-hl-cur' + (cur ? '' : ' gone')} aria-hidden={cur ? undefined : 'true'}>
            {shown ? <>
              <span class="pie-name">{shown.label}</span>
              {!shown.enabled && shown.why ? <span class="pie-why">{shown.why}</span> : null}
              <span class="pie-meta"><i>{shown.index + 1}</i>{keysOf(shown.id) ? <kbd>{keysOf(shown.id)}</kbd> : null}</span>
            </> : null}
          </div>
        </div>
      </div>
    </div>
  );
}

/** CSS mask (a data-URI SVG of the wedges and the hub) for the blurred disc; both the standard and the -webkit- property, since Safari needs the prefix. */
function maskOf(wedges: string[], S: number, n: number): Record<string, string> {
  const paths = wedges.map((d) => `<path d="${d}"/>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S * 2}" height="${S * 2}" viewBox="${-S} ${-S} ${S * 2} ${S * 2}"><g fill="#000">${paths}<circle r="${PIE_HUB}"/></g></svg>`;
  const url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  return n ? { maskImage: url, WebkitMaskImage: url } : {};
}
