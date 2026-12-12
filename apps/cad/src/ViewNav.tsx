import { useEffect, useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import { holdRepeat, type ViewRoll, type ViewTurn } from '@kit/viewport';
import { Tip } from '@kit/ui';
import { t } from './i18n';
import { cubeSize, navStep, rollArrows, useSig } from './viewNavPrefs';
export { CUBE_SIZES, sanitizeCubeSize, NAV_GROUPS, defaultGroups, parseGroups, loadGroups, type NavGroup } from './viewNavPrefs';

/** The arrows round the view cube: turn left/right, turn up/down and the two roll arrows. All six turn by the same step (the setting lives in viewNavPrefs and the view menu).
 *  Nothing is drawn behind the cube or the arrows: they float over the model. Home, Fit, the view menu and the layers are on the rail (ViewRail.tsx). */
export interface ViewNavProps {
  /** Turn the view by `step` degrees. */
  onTurn(turn: ViewTurn, step: number): void;
  onRoll(roll: ViewRoll, step: number): void;
}

const TURNS: ViewTurn[] = ['up', 'down', 'left', 'right'];

/** One button that turns on press, repeats while held, and also works from the keyboard (Enter and Space click it with no pointer). */
function StepButton(p: { cls: string; label: string; step: number; fire: () => void; children: preact.ComponentChildren }) {
  const fire = useRef(p.fire);
  fire.current = p.fire;
  const rep = useMemo(() => holdRepeat(() => fire.current()), []);
  useEffect(() => () => rep.up(), [rep]);
  return (
    <Tip label={p.label} keys={`${p.step}°`} side="left"><button type="button" class={'vn-btn ' + p.cls} aria-label={p.label}
      onPointerDown={(e) => { if (e.button !== 0 && e.pointerType === 'mouse') return; e.preventDefault(); e.stopPropagation(); rep.down(); }}
      onPointerUp={() => rep.up()} onPointerCancel={() => rep.up()} onPointerLeave={() => rep.up()} onBlur={() => rep.up()}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => { if (e.detail === 0) fire.current(); }}>
      {p.children}
    </button></Tip>
  );
}

/** The glyphs carry a halo (a wide stroke in the opposite tone under them) so they read over any model colour with nothing drawn behind them. */
const Triangle = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
    <path d="M12 5.5 20 18H4Z" fill="var(--g-halo)" stroke="var(--g-halo)" stroke-width="5.5" stroke-linejoin="round" />
    <path d="M12 5.5 20 18H4Z" fill="currentColor" />
  </svg>
);
const Curve = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
    <path d="M4.5 15.5A8.5 8.5 0 0 1 17 8" fill="none" stroke="var(--g-halo)" stroke-width="6" stroke-linecap="round" />
    <path d="M21 7.5 14.2 5.2 15.8 12Z" fill="var(--g-halo)" stroke="var(--g-halo)" stroke-width="3.5" stroke-linejoin="round" />
    <path d="M4.5 15.5A8.5 8.5 0 0 1 17 8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
    <path d="M21 7.5 14.2 5.2 15.8 12Z" fill="currentColor" />
  </svg>
);

export function ViewNav(p: ViewNavProps) {
  const step = useSig(navStep), pickedSize = useSig(cubeSize), pickedRoll = useSig(rollArrows);
  const size = pickedSize;   // the cube's size and roll arrows follow the settings on every layout (a finger has no other way to roll)
  const roll = pickedRoll;
  const box = useRef<HTMLDivElement>(null);
  // the cube canvas and the arrows' reserved width follow the arrows in play and --vn-scale (see the --vn rules in app.css)
  useLayoutEffect(() => {
    const host = box.current?.parentElement;
    if (host) host.setAttribute('data-vn', roll ? 'yaw pitch roll' : 'yaw pitch');
    return () => host?.removeAttribute('data-vn');
  }, [roll]);
  useLayoutEffect(() => {
    const host = box.current?.parentElement;
    if (host) host.style.setProperty('--vn-scale', String(size / 100));
    return () => host?.style.removeProperty('--vn-scale');
  }, [size]);
  // The arrow keys turn the view by the same step as the ring (Shift rolls), when nothing that takes arrow keys has the focus.
  const act = useRef(p); act.current = p;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || !e.key.startsWith('Arrow')) return;
      const el = e.target as HTMLElement | null;
      if (el && el !== document.body && !(el.tagName === 'CANVAS')) return;
      const a = act.current;
      if (e.shiftKey) { if (e.key === 'ArrowLeft') a.onRoll('ccw', step); else if (e.key === 'ArrowRight') a.onRoll('cw', step); else return; }
      else a.onTurn(e.key === 'ArrowLeft' ? 'left' : e.key === 'ArrowRight' ? 'right' : e.key === 'ArrowUp' ? 'up' : 'down', step);
      e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [step]);
  const labels: Record<ViewTurn, string> = { up: t('viewnav.up'), down: t('viewnav.down'), left: t('viewnav.left'), right: t('viewnav.right') };
  return (
    <div class="viewnav" data-ovr-reserve="right" ref={box} role="group" aria-label={t('viewnav.group')}>
      {TURNS.map((x) => (
        <StepButton key={x} cls={'vn-turn vn-' + x} label={labels[x]} step={step} fire={() => p.onTurn(x, step)}><Triangle /></StepButton>
      ))}
      {roll ? (
        <>
          <StepButton cls="vn-roll vn-ccw" label={t('viewnav.rollCcw')} step={step} fire={() => p.onRoll('ccw', step)}><Curve /></StepButton>
          <StepButton cls="vn-roll vn-cw" label={t('viewnav.rollCw')} step={step} fire={() => p.onRoll('cw', step)}><Curve /></StepButton>
        </>
      ) : null}
    </div>
  );
}
