import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { STEP_SIZES, DISPLAY_STYLES, type DisplayStyle } from '@kit/viewport';
import { Icon, Tip } from '@kit/ui';
import type { SavedView } from './savedViews';
import { viewShortcut } from './savedViews';
import { t } from './i18n';
import { CUBE_SIZES, cubeSize, navStep, rollArrows, setCubeSize, setNavStep, setRollArrows, useSig } from './viewNavPrefs';
const PREV_KEYS = 'Shift+Z';   // the key of view-previous

export type StdViewId = 'top' | 'front' | 'right' | 'back' | 'left' | 'bottom' | 'iso';
export const STD_VIEWS: Array<{ id: StdViewId; key: string }> = [
  { id: 'top', key: '1' }, { id: 'front', key: '2' }, { id: 'right', key: '3' }, { id: 'back', key: '4' }, { id: 'left', key: '5' }, { id: 'bottom', key: '6' }, { id: 'iso', key: '7' },
];
/** Named views shown in the menu itself; the rest are behind "All named views". */
export const MENU_VIEWS = 4;
export const MAX_NAMED = 24;

export interface ViewMenuProps {
  stdNow: StdViewId | null;
  onStd(id: StdViewId): void;
  canPrev: boolean;
  onPrev(): void;
  named: SavedView[];
  activeId: string | null;
  editId: string | null;
  onEdit(id: string): void;
  onEditDone(): void;
  onApply(id: string): void;
  onAdd(): void;
  onRename(id: string, name: string): void;
  onUpdate(id: string): void;
  onDelete(id: string): void;
  /** False while a sketch is open: the named views are hidden then. */
  showNamed: boolean;
  ortho: boolean;
  onProjection(): void;
  style: DisplayStyle;
  onStyle(s: DisplayStyle): void;
  sectionOn: boolean;
  canSection: boolean;
  onSection(): void;
  onDisplayOptions(): void;
  onSettings(): void;
  onLookNormal?: () => void;
  onClose(): void;
}

type Page = 'root' | 'standard' | 'style' | 'nav' | 'all';

/** The one view menu: standard views, previous view, named views (switch, save, rename, update and delete in place), projection, display style, section view and navigation. */
export function ViewMenu(p: ViewMenuProps): JSX.Element {
  const [page, setPage] = useState<Page>('root');
  const box = useRef<HTMLDivElement>(null);
  const step = useSig(navStep), size = useSig(cubeSize), roll = useSig(rollArrows);
  // focus the first row when the menu or a page opens; Esc goes one level back, then closes
  useEffect(() => { (box.current?.querySelector('[role^="menuitem"]:not([disabled])') as HTMLElement | null)?.focus(); }, [page]);
  const onKey = (e: KeyboardEvent): void => {
    const rows = [...(box.current?.querySelectorAll('[data-row]:not([disabled])') ?? [])] as HTMLElement[];
    const i = rows.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); rows[(i + 1) % rows.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); rows[(i - 1 + rows.length) % rows.length]?.focus(); }
    else if (e.key === 'Home') { e.preventDefault(); rows[0]?.focus(); }
    else if (e.key === 'End') { e.preventDefault(); rows[rows.length - 1]?.focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (page === 'root') p.onClose(); else setPage('root'); }
    else if (e.key === 'ArrowLeft' && page !== 'root') { e.preventDefault(); setPage('root'); }
    else return;
    e.stopPropagation();
  };
  const run = (fn: () => void) => () => { fn(); p.onClose(); };
  const Back = () => <button type="button" role="menuitem" data-row class="vm-row vm-back" onClick={() => setPage('root')}><Icon name="chevron" size={14} /><span>{t('vmenu.back')}</span></button>;
  const check = (on: boolean) => <span class="vm-check" aria-hidden="true">{on ? '✓' : ''}</span>;

  const named = (v: SavedView, i: number): JSX.Element => {
    const key = viewShortcut(i);
    return p.editId === v.id ? (
      <input key={v.id} class="vm-edit" aria-label={t('views.rename')} maxLength={40} value={v.name}
        ref={(el) => { if (el && document.activeElement !== el) { el.focus(); el.select(); } }}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') { p.onRename(v.id, (e.currentTarget as HTMLInputElement).value); p.onEditDone(); } else if (e.key === 'Escape') p.onEditDone(); }}
        onBlur={(e) => { p.onRename(v.id, (e.currentTarget as HTMLInputElement).value); p.onEditDone(); }} />
    ) : (
      <div key={v.id} class={'vm-named' + (p.activeId === v.id ? ' on' : '')} data-view={v.id}>
        <button type="button" role="menuitemradio" aria-checked={p.activeId === v.id} data-row class="vm-row"
          onKeyDown={(e) => { if (e.key === 'F2') { e.preventDefault(); e.stopPropagation(); p.onEdit(v.id); } else if (e.key === 'Delete') { e.preventDefault(); e.stopPropagation(); p.onDelete(v.id); } }}
          onClick={run(() => p.onApply(v.id))}>
          {check(p.activeId === v.id)}<span class="vm-lab">{v.name}</span>{key ? <kbd>{key}</kbd> : null}
        </button>
        <span class="vm-acts">
          <Tip label={t('vmenu.rename')} side="top"><button type="button" aria-label={t('vmenu.rename')} class="vm-act" onClick={() => p.onEdit(v.id)}><Icon name="edit" size={14} /></button></Tip>
          <Tip label={t('vmenu.update')} side="top"><button type="button" aria-label={t('vmenu.update')} class="vm-act" onClick={() => p.onUpdate(v.id)}><Icon name="refresh" size={14} /></button></Tip>
          <Tip label={t('vmenu.delete')} side="top"><button type="button" aria-label={t('vmenu.delete')} class="vm-act" onClick={() => p.onDelete(v.id)}><Icon name="trash" size={14} /></button></Tip>
        </span>
      </div>
    );
  };

  return (
    <div class="view-menu" role="menu" aria-label={t('vmenu.title')} ref={box} onKeyDown={onKey}>
      {page === 'root' ? (
        <>
          <div class="vm-head" aria-live="polite">{t('vmenu.current', { name: p.stdNow ? t('cmd.view-' + p.stdNow) : (p.named.find((v) => v.id === p.activeId)?.name ?? t('rail.custom')) })}</div>
          {p.onLookNormal ? <button type="button" role="menuitem" data-row class="vm-row" onClick={run(p.onLookNormal)}><span class="vm-check" />{t('vmenu.lookNormal')}</button> : null}
          <button type="button" role="menuitem" aria-haspopup="menu" data-row class="vm-row" onClick={() => setPage('standard')}><span class="vm-check" /><span class="vm-lab">{t('vmenu.standard')}</span><Icon name="chevron" size={14} /></button>
          <button type="button" role="menuitem" data-row class="vm-row" disabled={!p.canPrev} title={p.canPrev ? undefined : t('vmenu.previousNone')} onClick={run(p.onPrev)}><span class="vm-check" /><span class="vm-lab">{t('vmenu.previous')}</span><kbd>{PREV_KEYS}</kbd></button>
          {p.showNamed ? (
            <>
              <div class="vm-sep" role="separator" />
              <div class="vm-head vm-head2"><span>{t('vmenu.named')}</span><span>{t('vmenu.count', { n: p.named.length, max: MAX_NAMED })}</span></div>
              {p.named.length === 0 ? <div class="vm-note">{t('vmenu.none')}</div> : p.named.slice(0, MENU_VIEWS).map((v, i) => named(v, i))}
              {p.named.length > MENU_VIEWS ? <button type="button" role="menuitem" aria-haspopup="menu" data-row class="vm-row" onClick={() => setPage('all')}><span class="vm-check" /><span class="vm-lab">{t('vmenu.all', { n: p.named.length })}</span><Icon name="chevron" size={14} /></button> : null}
              <button type="button" role="menuitem" data-row class="vm-row" disabled={p.named.length >= MAX_NAMED} title={p.named.length >= MAX_NAMED ? t('vmenu.saveFull') : undefined} onClick={() => p.onAdd()}><span class="vm-check" aria-hidden="true">+</span><span class="vm-lab">{t('vmenu.save')}</span></button>
            </>
          ) : null}
          <div class="vm-sep" role="separator" />
          <button type="button" role="menuitemcheckbox" aria-checked={!p.ortho} data-row class="vm-row" onClick={run(p.onProjection)}>{check(!p.ortho)}<span class="vm-lab">{t('vmenu.perspective')}</span><kbd>P</kbd></button>
          <button type="button" role="menuitem" aria-haspopup="menu" data-row class="vm-row" onClick={() => setPage('style')}><span class="vm-check" /><span class="vm-lab">{t('vmenu.style')}</span><Icon name="chevron" size={14} /></button>
          <button type="button" role="menuitemcheckbox" aria-checked={p.sectionOn} data-row class="vm-row" disabled={!p.canSection} onClick={run(p.onSection)}>{check(p.sectionOn)}<span class="vm-lab">{t('vmenu.section')}</span></button>
          <div class="vm-sep" role="separator" />
          <button type="button" role="menuitem" data-row class="vm-row" onClick={run(p.onDisplayOptions)}><span class="vm-check" /><span class="vm-lab">{t('vmenu.displayOptions')}</span></button>
          <button type="button" role="menuitem" aria-haspopup="menu" data-row class="vm-row" onClick={() => setPage('nav')}><span class="vm-check" /><span class="vm-lab">{t('vmenu.navigation')}</span><Icon name="chevron" size={14} /></button>
        </>
      ) : null}
      {page === 'standard' ? (
        <>
          <Back />
          {STD_VIEWS.map((v) => <button key={v.id} type="button" role="menuitemradio" aria-checked={p.stdNow === v.id} data-row class="vm-row" onClick={run(() => p.onStd(v.id))}>{check(p.stdNow === v.id)}<span class="vm-lab">{t('cmd.view-' + v.id)}</span><kbd>{v.key}</kbd></button>)}
        </>
      ) : null}
      {page === 'style' ? (
        <>
          <Back />
          {DISPLAY_STYLES.map((s, i) => <button key={s} type="button" role="menuitemradio" aria-checked={p.style === s} data-row class="vm-row" onClick={run(() => p.onStyle(s))}>{check(p.style === s)}<span class="vm-lab">{t('style.' + s)}</span><kbd>{`Alt+${i + 1}`}</kbd></button>)}
        </>
      ) : null}
      {page === 'all' ? (
        <>
          <Back />
          <div class="vm-scroll">{p.named.map((v, i) => named(v, i))}</div>
        </>
      ) : null}
      {page === 'nav' ? (
        <>
          <Back />
          <div class="vm-head vm-head2"><span>{t('vmenu.step')}</span></div>
          <div class="vm-seg" role="group" aria-label={t('vmenu.step')}>
            {STEP_SIZES.map((n) => <button key={n} type="button" role="menuitemradio" aria-checked={step === n} data-row class={step === n ? 'on' : ''} onClick={() => setNavStep(n)}>{t('viewnav.degrees', { n })}</button>)}
          </div>
          <div class="vm-head vm-head2"><span>{t('vmenu.cubeSize')}</span></div>
          <div class="vm-seg" role="group" aria-label={t('vmenu.cubeSize')}>
            {CUBE_SIZES.map((n) => <button key={n} type="button" role="menuitemradio" aria-checked={size === n} data-row data-size={n} class={size === n ? 'on' : ''} onClick={() => setCubeSize(n)}>{t('viewnav.percent', { n })}</button>)}
          </div>
          <button type="button" role="menuitemcheckbox" aria-checked={roll} data-row class="vm-row" onClick={() => setRollArrows(!roll)}>{check(roll)}<span class="vm-lab">{t('vmenu.rollArrows')}</span></button>
          <div class="vm-sep" role="separator" />
          <button type="button" role="menuitem" data-row class="vm-row" onClick={run(p.onSettings)}><span class="vm-check" /><span class="vm-lab">{t('vmenu.settings')}</span></button>
        </>
      ) : null}
    </div>
  );
}
