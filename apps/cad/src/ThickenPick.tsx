// The Thicken panel's own parts: the list of surfaces (picked in the view) and the largest wall that fits.
import type { JSX } from 'preact';
import { useContext, useEffect, useRef, useState } from 'preact/hooks';
import type { PartDoc } from '@ck/part-model';
import { ChipList, RefHoverContext, EditorSection as Section, type ChipItem } from '@kit/ui';
import type { ThinActions } from './FeatureOptions';
import type { ThickenLimit } from './thickenRules';
import { t } from './i18n';

type Wire = Record<string, unknown>;

export function ThickenSurfaces(p: { eff: Wire; change: (patch: Wire) => void; doc: PartDoc | null; actions?: ThinActions; pickingPath?: string | null; onPick?(path: string): void }): JSX.Element {
  const id = String(p.eff.id ?? '');
  const list = Array.isArray(p.eff.surfaces) ? (p.eff.surfaces as string[]) : p.actions?.thickenSurfaces?.(id) ?? (p.eff.surface ? [String(p.eff.surface)] : []);
  const rh = useContext(RefHoverContext);
  const feat = (s: string) => (p.doc?.features ?? []).find((x) => x.id === s) as Wire | undefined;
  // the chip is narrow: it shows what tells the sheets apart (the name given, else the id), the title says the whole thing
  const name = (s: string) => String(feat(s)?.name || s);
  const full = (s: string) => { const f = feat(s); return f ? `${f.name ? `${String(f.name)}, ` : ''}${t('feature.' + String(f.type), undefined, String(f.type))} ${s}` : s; };
  // a sheet already thickened is gone from the view: its wall is what lights then
  const shown = (s: string) => String((p.doc?.features ?? []).find((x) => (x as Wire).type === 'thicken' && (x as Wire).surface === s)?.id ?? s);
  const on = p.pickingPath === 'surfaces';
  return (
    <Section id="thickenSurfaces" title={t('opt.thicken.surfaces')}>
      <div class="fedit-fld" data-path="surfaces">
        <ChipList class="fedit-chip-list" items={list.map((s): ChipItem => ({ key: s, label: name(s), title: full(s), kind: 'ref' }))}
          removeLabel={(c) => t('opt.thicken.removeSurface', { name: c.label })} onRemove={(c) => p.change({ surfaces: list.filter((s) => s !== c.key) })}
          onHover={(c) => rh?.hover?.('surfaces', c ? shown(c.key) : null)} />
        {p.onPick ? <button type="button" class={'fedit-pick' + (on ? ' on' : '')} data-act="pick-surfaces" aria-pressed={on} onClick={() => p.onPick!('surfaces')}>{on ? t('ui.editor.pickDone') : t('opt.thicken.pickSurfaces')}</button> : null}
      </div>
      <div class="fedit-hint-line">{t('opt.thicken.pickNote')}</div>
      {list.length ? null : <div class="fedit-note fedit-warn" role="alert">{t('opt.thicken.noSurface')}</div>}
    </Section>
  );
}

/** "Max about N mm here", worked out once the panel is open and again when the surfaces or the side change; the limiting face lights while the line is pointed at. */
export function ThickenMax(p: { eff: Wire; actions?: ThinActions }): JSX.Element | null {
  const [limit, setLimit] = useState<ThickenLimit | null>(null);
  const rh = useContext(RefHoverContext);
  const key = JSON.stringify([p.eff.id, p.eff.surfaces ?? p.eff.surface, p.eff.side]);
  const latest = useRef(p);
  latest.current = p;
  useEffect(() => {
    let live = true;
    setLimit(null);
    const { eff, actions } = latest.current;
    const draft = { thickness: eff.thickness, side: eff.side, ...(Array.isArray(eff.surfaces) ? { surfaces: eff.surfaces } : {}) };
    void actions?.thickenLimit?.(String(eff.id ?? ''), draft).then((l) => { if (live) setLimit(l); }, () => {});
    return () => { live = false; };
  }, [key]);
  if (!limit) return null;
  const light = (on: boolean) => { if (limit.face) rh?.hover?.('thickness', on ? limit.face : null); };
  return <div class="fedit-hint-line fedit-readout" data-readout="maxThickness" tabIndex={0} onMouseEnter={() => light(true)} onMouseLeave={() => light(false)} onFocus={() => light(true)} onBlur={() => light(false)}>{t('opt.thicken.max', { mm: String(limit.max) })}</div>;
}
