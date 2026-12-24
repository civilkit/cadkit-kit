import type { JSX } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { Icon, Tip } from '@kit/ui';
import { t } from './i18n';
import type { SavedView } from './savedViews';
import { ViewMenu, type ViewMenuProps } from './ViewMenu';
import { useViewportTap } from './useViewportTap';
import { closeRailPopup, railPopup, toggleRailPopup } from './displayPanelState';

export const RAIL_LAYERS = ['edges', 'sketches', 'curves', 'planes', 'axes'] as const;
export type RailLayer = (typeof RAIL_LAYERS)[number];
export type LayerSet = Record<RailLayer, boolean>;

/** Alt-click on a layer: show only that one, remembering the set to bring back; Alt-click on it again (while it is the only one on) restores. */
export function soloLayers(now: LayerSet, id: RailLayer, saved: LayerSet | null): { next: LayerSet; saved: LayerSet | null } {
  const only = RAIL_LAYERS.every((l) => now[l] === (l === id));
  if (only && saved) return { next: { ...saved }, saved: null };
  const next = Object.fromEntries(RAIL_LAYERS.map((l) => [l, l === id])) as LayerSet;
  return { next, saved: saved ?? { ...now } };
}
export const layersOn = (s: LayerSet): number => RAIL_LAYERS.filter((l) => s[l]).length;

export interface ViewRailProps {
  /** The caption under the view button: the standard view's name, a named view's, or Custom. */
  viewLabel: string;
  menu: Omit<ViewMenuProps, 'onClose' | 'onDelete'> & { onDelete(id: string): void; onRestore(v: SavedView, index: number): void };
  layers: LayerSet;
  onLayers(patch: Partial<LayerSet>): void;
  /** The key bound to a layer command, if any (shown in its tip). */
  layerKey?(id: RailLayer): string | undefined;
  onHome(): void;
  onFit(): void;
  displayOpen: boolean;
  onDisplay(): void;
}

/** The slim glass rail down the right edge: the view menu button (captioned with the current view), Home, Fit, one Layers button with a flyout that stays open, and Display. It never scrolls. */
export function ViewRail(p: ViewRailProps): JSX.Element {
  const menu = railPopup.value === 'menu', fly = railPopup.value === 'layers';   // one popup at a time: see displayPanelState
  const [undo, setUndo] = useState<{ v: SavedView; i: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const solo = useRef<LayerSet | null>(null);
  const menuBtn = useRef<HTMLButtonElement>(null);
  // a click or tap on empty viewport space closes the menu and the flyout; a drag (orbit, pan) leaves them open; a press on the rail itself never does
  const closeAll = useCallback(() => { closeRailPopup(); }, []);
  useViewportTap(railPopup.value !== null, closeAll);
  useEffect(() => {
    if (!menu && !fly) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { closeAll(); menuBtn.current?.focus(); } };
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('keydown', esc); };
  }, [menu, fly, closeAll]);
  useEffect(() => {
    if (!undo) return;
    const id = setTimeout(() => setUndo(null), 6000);
    return () => clearTimeout(id);
  }, [undo]);
  const n = layersOn(p.layers);
  const caption = p.viewLabel.length > 7 ? p.viewLabel.slice(0, 7) : p.viewLabel;
  const toggle = (id: RailLayer, e: { altKey: boolean }): void => {
    if (e.altKey) { const r = soloLayers(p.layers, id, solo.current); solo.current = r.saved; p.onLayers(r.next); return; }
    solo.current = null;
    p.onLayers({ [id]: !p.layers[id] });
  };
  return (
    <div class="view-rail" data-ovr-reserve="right" ref={box}>
      <div class="rail glass" role="toolbar" aria-orientation="vertical" aria-label={t('rail.group')}>
        <Tip label={t('rail.view', { name: p.viewLabel })} hint={t('rail.viewTip')} keys="V" side="left">
          <button type="button" ref={menuBtn} class={'rail-btn rail-view' + (menu ? ' on' : '')} aria-label={t('rail.view', { name: p.viewLabel })} aria-haspopup="menu" aria-expanded={menu}
            onClick={() => toggleRailPopup('menu')}>
            <Icon name="view-iso" size={18} /><span class="rail-cap">{caption}</span>
          </button>
        </Tip>
        <Tip label={t('rail.home')} keys="7" side="left"><button type="button" class="rail-btn" aria-label={t('rail.home')} onClick={p.onHome}><Icon name="view-home" size={18} /><span class="rail-lab">{t('rail.homeShort')}</span></button></Tip>
        <Tip label={t('rail.fit')} keys="Z" side="left"><button type="button" class="rail-btn" aria-label={t('rail.fit')} onClick={p.onFit}><Icon name="fit" size={18} /><span class="rail-lab">{t('rail.fitShort')}</span></button></Tip>
        <div class="rail-sep" role="separator" />
        <Tip label={t('rail.layers')} hint={t('rail.layersCount', { n, total: RAIL_LAYERS.length })} side="left">
          <button type="button" class={'rail-btn rail-layers' + (fly ? ' on' : '')} aria-label={t('rail.layers')} aria-haspopup="true" aria-expanded={fly}
            onClick={() => toggleRailPopup('layers')}>
            <Icon name="layers" size={18} /><span class="rail-lab">{t('rail.layers')}</span><span class="rail-badge" data-testid="layers-badge">{n}</span>
          </button>
        </Tip>
        <div class="rail-sep" role="separator" />
        <Tip label={t('rail.display')} hint={t('rail.displayTip')} side="left">
          <button type="button" class={'rail-btn display-btn' + (p.displayOpen ? ' on' : '')} aria-label={t('rail.display')} aria-haspopup="true" aria-expanded={p.displayOpen} data-nonmodal="" onClick={p.onDisplay}><Icon name="display" size={18} /><span class="rail-lab">{t('rail.displayShort')}</span></button>
        </Tip>
      </div>
      {fly ? (
        <div class="rail-fly glass" role="group" aria-label={t('rail.layers')}>
          {RAIL_LAYERS.map((id) => (
            <Tip key={id} label={t('layer.' + id)} keys={p.layerKey?.(id)} hint={t('rail.layersHint')} side="bottom">
              <button type="button" class={'rail-btn' + (p.layers[id] ? ' on' : '')} data-layer={id} aria-label={t('layer.' + id)} aria-pressed={p.layers[id]}
                onClick={(e) => toggle(id, e)}><Icon name={'layer-' + id} size={18} /><span class="rail-lab">{t('layer.' + id)}</span></button>
            </Tip>
          ))}
        </div>
      ) : null}
      {menu ? (
        <div class="rail-menu glass">
          <ViewMenu {...p.menu} onClose={() => { closeRailPopup('menu'); menuBtn.current?.focus(); }}
            onDelete={(id) => {
              const i = p.menu.named.findIndex((v) => v.id === id);
              if (i < 0) return;
              setUndo({ v: p.menu.named[i], i });
              p.menu.onDelete(id);
            }} />
        </div>
      ) : null}
      {undo ? (
        <div class="rail-undo glass" role="status" data-testid="view-undo">
          <span>{t('vmenu.deleted', { name: undo.v.name })}</span>
          <button type="button" class="btn" onClick={() => { p.menu.onRestore(undo.v, undo.i); setUndo(null); }}>{t('vmenu.undo')}</button>
        </div>
      ) : null}
    </div>
  );
}
