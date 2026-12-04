import { useEffect, useRef, useState } from 'preact/hooks';
import { Component, type JSX } from 'preact';
import { Icon, textAttrs, createSlowClick } from '@kit/ui';
import { DEFAULT_APPEARANCE, FINISHES, PICK_OPACITY, finishParams } from '@kit/viewport';
import { t } from './i18n';
import { locale } from '@kit/i18n';
import { TexturePicker, type LibraryControls } from './SurfaceControls';
import { FINISH_LABEL_KEY, GLASS_PRESET, SWATCH_DEFAULT, type BodyLookSpec, type BodyRow, type Finish } from './bodies';

export interface BodiesPanelProps {
  rows: BodyRow[];
  /** keys of the bodies selected in the viewport or in this list */
  selected: string[];
  onSelect(key: string, additive: boolean): void;
  onToggleHidden(key: string): void;
  onSolo(key: string): void;
  onShowAll(): void;
  onHideOthers(): void;
  /** Isolate: the selected bodies stay solid and the rest is ghosted (view only); `isolated` is how many are kept (0 = not isolating); Exit puts the view back. */
  onIsolate?(): void;
  onExitIsolate?(): void;
  isolated?: number;
  onRename(key: string, name: string): void;
  /** Edits of whole bodies (features): a copy in place, delete, and the first body combined with the others. Without them the buttons are not shown. */
  onCopy?(key: string): void;
  onRemove?(keys: string[]): void;
  onCombine?(op: 'union' | 'cut' | 'intersect' | 'split', keys: string[]): void;
  onLook(key: string, patch: Partial<Record<keyof BodyLookSpec, BodyLookSpec[keyof BodyLookSpec] | undefined>>): void;
  /** The online texture library, when the app has one: a body's texture is chosen from it. Without it the texture choice is not shown. */
  library?: LibraryControls;
  /** The name of the feature that made a body (its `origin`), shown under the body's name; without it the line is not shown. */
  madeBy?(origin: string): string | null;
  /** Under each name say what the body is (solid or surface) and its face count: for a view-only import, which has no feature to name it by. */
  kindLine?: boolean;
}

const fmtVol = (v: number | null): string => (v === null ? '' : v >= 1000 ? `${(v / 1000).toFixed(v >= 1e5 ? 0 : 1)} cm³` : `${v.toFixed(v >= 100 ? 0 : 1)} mm³`);

/** The Bodies list: one row per lump of the result. The eye and the solo button are view state (no feature, no undo step); the detail below the
 *  list edits the selected body's colour, opacity and finish. Keyboard: arrows move, Space shows or hides, Enter selects, F2 renames. */
export function BodiesPanel(p: BodiesPanelProps): JSX.Element {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLUListElement>(null);
  const rowsRef = useRef(p.rows); rowsRef.current = p.rows;
  const slowRef = useRef<ReturnType<typeof createSlowClick> | null>(null);
  // a slow second click on the only selected body renames it
  const slow = (slowRef.current ??= createSlowClick((key) => { const r = rowsRef.current.find((x) => x.key === key); if (r) { setRenaming(key); setDraft(r.name); } }));
  useEffect(() => () => slow.cancel(), []);
  const hiddenN = p.rows.filter((r) => r.hidden).length;
  const cur = p.rows.find((r) => r.key === p.selected[p.selected.length - 1]) ?? null;
  useEffect(() => { if (renaming && !p.rows.some((r) => r.key === renaming)) setRenaming(null); }, [p.rows, renaming]);
  const focusRow = (i: number): void => { (listRef.current?.querySelectorAll<HTMLElement>('li.body-row')[i])?.focus(); };
  const commit = (): void => { if (renaming) p.onRename(renaming, draft); setRenaming(null); };
  // the rows read the handlers through this (always the latest), so a row whose own values did not change is not drawn again: a big
  // assembly's list (950 rows) was diffed whole on every render of the app (each body hidden, each tab switch)
  const ctx = useRef<RowCtx>(null as unknown as RowCtx);
  ctx.current = { p, slow, setRenaming, setDraft, focusRow, commit, count: p.rows.length };
  const madeByOf = new Map<string, string | null>();
  const lang = locale.value;   // a row's words change with the language

  const hint = p.rows.length ? <div class="bodies-hint">{t('bodies.pick')}</div> : null;
  const detail = cur ? <LookEditor row={cur} onLook={(patch) => p.onLook(cur.key, patch)} {...(p.library ? { library: p.library } : {})} /> : hint;
  return (
    <section class="bodies" aria-label={t('bodies.title')}>
      <header class="bodies-head">
        <span class="bodies-count" aria-live="polite">{t('bodies.count', { count: p.rows.length })}{hiddenN ? ' · ' + t('bodies.hiddenCount', { count: hiddenN }) : ''}</span>
        <span class="bodies-actions">
          <button type="button" class="bodies-btn" disabled={!hiddenN} onClick={p.onShowAll}>{t('bodies.showAll')}</button>
          <button type="button" class="bodies-btn" disabled={!p.selected.length || p.rows.length < 2} onClick={p.onHideOthers}>{t('bodies.hideOthers')}</button>
          {p.onIsolate ? <button type="button" class="bodies-btn" data-action="isolate" title={t('bodies.isolate.tip')} disabled={p.rows.length < 2} onClick={p.onIsolate}>{t('bodies.isolate')}</button> : null}
        </span>
      </header>
      {p.isolated ? (
        <div class="bodies-isolated" role="status" data-testid="isolated-pill"><span>{t('bodies.isolate.pill', { count: p.isolated })}</span><button type="button" class="bodies-btn" data-action="exit-isolate" onClick={p.onExitIsolate}>{t('bodies.isolate.exit')}</button></div>
      ) : null}
      {p.onCopy && p.onRemove && p.onCombine && p.rows.length ? (
        <div class="bodies-edit" role="group" aria-label={t('bodies.editGroup')}>
          <button type="button" class="bodies-btn" disabled={p.selected.length !== 1} title={t('bodies.copyTip')} onClick={() => p.onCopy!(p.selected[0])}>{t('bodies.copy')}</button>
          <button type="button" class="bodies-btn" disabled={!p.selected.length} title={t('bodies.removeTip')} onClick={() => p.onRemove!(p.selected)}>{t('bodies.remove')}</button>
          {(['union', 'cut', 'intersect', 'split'] as const).map((op) => (
            <button key={op} type="button" class="bodies-btn" disabled={p.selected.length < 2} title={t('bodies.combineTip')} onClick={() => p.onCombine!(op, p.selected)}>{t(op === 'union' ? 'bodies.join' : op === 'cut' ? 'bodies.cut' : op === 'intersect' ? 'bodies.intersect' : 'bodies.split')}</button>
          ))}
        </div>
      ) : null}
      {p.rows.length === 0 ? <div class="empty">{t('bodies.empty')}</div> : (
        <ul class="body-list" role="listbox" aria-multiselectable="true" aria-label={t('bodies.list')} ref={listRef}>
          {p.rows.map((r, i) => {
            const origin = r.origin ? (madeByOf.has(r.origin) ? madeByOf.get(r.origin)! : madeByOf.set(r.origin, p.madeBy?.(r.origin) ?? null).get(r.origin)!) : null;
            return <BodyRowItem key={r.key} r={r} i={i} sel={p.selected.includes(r.key)} madeBy={origin} kindLine={!!p.kindLine}
              renaming={renaming === r.key} draft={renaming === r.key ? draft : ''} ctx={ctx} lang={lang} />;
          })}
        </ul>
      )}
      {detail}
    </section>
  );
}

interface RowCtx {
  p: BodiesPanelProps; slow: ReturnType<typeof createSlowClick>; setRenaming(k: string | null): void; setDraft(v: string): void;
  focusRow(i: number): void; commit(): void; count: number;
}
interface RowProps { r: BodyRow; i: number; sel: boolean; madeBy: string | null; kindLine: boolean; renaming: boolean; draft: string; ctx: { current: RowCtx }; lang: string }
/** What a row shows: when none of it changed, the row is left as it is. */
const sameRow = (a: RowProps, b: RowProps): boolean => a.r.key === b.r.key && a.r.name === b.r.name && a.r.hidden === b.r.hidden && !!a.r.surface === !!b.r.surface
  && a.r.faces.length === b.r.faces.length && a.r.volume === b.r.volume && a.r.origin === b.r.origin && a.r.look.color === b.r.look.color && a.r.look.opacity === b.r.look.opacity
  && a.i === b.i && a.sel === b.sel && a.madeBy === b.madeBy && a.kindLine === b.kindLine && a.renaming === b.renaming && a.draft === b.draft && a.ctx === b.ctx && a.lang === b.lang;
/** A row drawn again only when what it shows changed (preact core, not compat: compat changes how events behave across the app's tests). */
class BodyRowItem extends Component<RowProps> {
  shouldComponentUpdate(next: RowProps): boolean { return !sameRow(this.props, next); }
  render(): JSX.Element { return bodyRow(this.props); }
}
function bodyRow({ r, i, sel, madeBy, kindLine, renaming, draft, ctx }: RowProps): JSX.Element {
  const sw = r.look.color ?? SWATCH_DEFAULT;
  const c = () => ctx.current;
  return (
    <li class={'body-row' + (sel ? ' sel' : '') + (r.hidden ? ' off' : '')} role="option" aria-selected={sel} tabIndex={0} data-key={r.key}
      aria-label={r.name + (r.hidden ? ', ' + t('bodies.hidden') : '')}
      onClick={(e) => { const { p, slow } = c(); slow.click(r.key, p.selected.length === 1 && p.selected[0] === r.key, !(e.shiftKey || e.ctrlKey || e.metaKey)); p.onSelect(r.key, e.shiftKey || e.ctrlKey || e.metaKey); }}
      onDblClick={() => { const x = c(); x.slow.cancel(); x.setRenaming(r.key); x.setDraft(r.name); }}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        const x = c();
        if (e.key === ' ') { e.preventDefault(); x.p.onToggleHidden(r.key); }
        else if (e.key === 'Enter') { e.preventDefault(); x.p.onSelect(r.key, e.shiftKey); }
        else if (e.key === 'F2') { e.preventDefault(); x.setRenaming(r.key); x.setDraft(r.name); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); x.focusRow(Math.min(x.count - 1, i + 1)); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); x.focusRow(Math.max(0, i - 1)); }
      }}>
      <button type="button" class="body-eye" aria-pressed={!r.hidden} aria-label={(r.hidden ? t('bodies.show') : t('bodies.hide')) + ': ' + r.name} title={r.hidden ? t('bodies.show') : t('bodies.hide')}
        onClick={(e) => { e.stopPropagation(); c().p.onToggleHidden(r.key); }}><Icon name={r.hidden ? 'eye-off' : 'eye'} size={15} /></button>
      <span class="body-swatch" style={{ background: sw, opacity: Math.max(0.25, r.look.opacity ?? 1) }} aria-hidden="true" />
      {renaming ? (
        <input {...textAttrs} class="body-name-edit" value={draft} aria-label={t('bodies.rename')} autoFocus
          onClick={(e) => e.stopPropagation()} onInput={(e) => c().setDraft((e.currentTarget as HTMLInputElement).value)} onBlur={() => c().commit()}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') c().commit(); else if (e.key === 'Escape') c().setRenaming(null); }} />
      ) : (
        <span class="body-names">
          <span class="body-name" title={r.name}>{r.name}</span>
          {kindLine ? <span class="body-origin">{t(r.surface ? 'bodies.kind.surface' : 'bodies.kind.solid', { faces: r.faces.length })}</span> : null}
          {madeBy ? <span class="body-origin">{t('bodies.madeBy', { name: madeBy })}</span> : null}
        </span>
      )}
      <span class="body-vol">{fmtVol(r.volume)}</span>
      <button type="button" class="body-solo" aria-label={t('bodies.solo') + ': ' + r.name} title={t('bodies.solo')}
        onClick={(e) => { e.stopPropagation(); c().p.onSolo(r.key); }}><Icon name="isolate" size={15} /></button>
    </li>
  );
}

function LookEditor(p: { row: BodyRow; library?: LibraryControls; onLook(patch: Partial<Record<keyof BodyLookSpec, BodyLookSpec[keyof BodyLookSpec] | undefined>>): void }): JSX.Element {
  const l = p.row.look;
  const op = Math.round((l.opacity ?? 1) * 100);
  const fp = finishParams(l.finish);   // what the finish gives; the sliders override it (a file's PBR values come in this way)
  const met = Math.round((l.metallic ?? fp.metalness) * 100), rough = Math.round((l.roughness ?? fp.roughness) * 100);
  const coat = Math.round((l.clearcoat ?? 0) * 100);
  const NO_PBR = { metallic: undefined, roughness: undefined };
  const id = 'body-look-' + p.row.key.replace(/\W/g, '_');
  return (
    <div class="body-look" role="group" aria-label={t('bodies.appearance') + ': ' + p.row.name}>
      <div class="body-look-title">{t('bodies.appearance')}</div>
      <label class="body-field" for={id + '-c'}><span>{t('bodies.color')}</span>
        <input id={id + '-c'} type="color" value={l.color ?? SWATCH_DEFAULT} onInput={(e) => p.onLook({ color: (e.currentTarget as HTMLInputElement).value })} />
      </label>
      <label class="body-field" for={id + '-o'}><span>{t('bodies.opacity')}</span>
        <input id={id + '-o'} type="range" min={5} max={100} step={1} value={op} aria-valuetext={`${op}%`} onInput={(e) => { const v = Number((e.currentTarget as HTMLInputElement).value) / 100; p.onLook({ opacity: v >= 1 ? undefined : v }); }} />
        <output>{op}%</output>
      </label>
      {op / 100 < PICK_OPACITY ? <div class="bodies-hint">{t('bodies.clear')}</div> : null}
      <label class="body-field" for={id + '-f'}><span>{t('bodies.finish')}</span>
        <select id={id + '-f'} value={l.finish ?? ''} onChange={(e) => { const v = (e.currentTarget as HTMLSelectElement).value; p.onLook({ finish: v ? (v as Finish) : undefined, ...NO_PBR }); }}>
          <option value="">{t('bodies.finish.default')}</option>
          {FINISHES.map((f) => <option key={f} value={f}>{t(FINISH_LABEL_KEY[f])}</option>)}
        </select>
      </label>
      <label class="body-field" for={id + '-m'}><span>{t('bodies.metallic')}</span>
        <input id={id + '-m'} type="range" min={0} max={100} step={1} value={met} aria-valuetext={`${met}%`} onInput={(e) => p.onLook({ metallic: Number((e.currentTarget as HTMLInputElement).value) / 100 })} />
        <output>{met}%</output>
      </label>
      <label class="body-field" for={id + '-r'}><span>{t('bodies.roughness')}</span>
        <input id={id + '-r'} type="range" min={0} max={100} step={1} value={rough} aria-valuetext={`${rough}%`} onInput={(e) => p.onLook({ roughness: Number((e.currentTarget as HTMLInputElement).value) / 100 })} />
        <output>{rough}%</output>
      </label>
      <label class="body-field" for={id + '-cc'}><span>{t('bodies.clearcoat')}</span>
        <input id={id + '-cc'} type="range" min={0} max={100} step={1} value={coat} aria-valuetext={`${coat}%`} onInput={(e) => { const v = Number((e.currentTarget as HTMLInputElement).value) / 100; p.onLook({ clearcoat: v > 0 ? v : undefined }); }} />
        <output>{coat}%</output>
      </label>
      {p.library ? (
        <div class="body-texture surface-controls" data-testid="body-texture">
          <TexturePicker appearance={{ ...DEFAULT_APPEARANCE, ...(l.texture ? { texture: l.texture } : {}) }} onAppearance={(patch) => p.onLook({ texture: patch.texture })} library={p.library} />
          {l.texture && op < 100 ? <div class="bodies-hint">{t('bodies.texture.clear')}</div> : null}
        </div>
      ) : null}
      <div class="body-presets">
        <button type="button" class="bodies-btn" onClick={() => p.onLook({ ...GLASS_PRESET, ...NO_PBR })}>{t('bodies.preset.glass')}</button>
        <button type="button" class="bodies-btn" onClick={() => p.onLook({ color: '#e4e7ea', finish: 'chrome', opacity: undefined, ...NO_PBR })}>{t('bodies.preset.chrome')}</button>
        <button type="button" class="bodies-btn" disabled={!Object.keys(l).length} onClick={() => p.onLook({ color: undefined, opacity: undefined, finish: undefined, clearcoat: undefined, texture: undefined, ...NO_PBR })}>{t('bodies.reset')}</button>
      </div>
    </div>
  );
}
