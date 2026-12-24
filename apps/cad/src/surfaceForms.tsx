// The editors of Extruded surface, Revolved surface, Offset surface and Match surface. Before these, the generic editor drew only the
// fields the command happened to write, so a working kernel option (Flip on an extruded or revolved surface, Keep the source and Flip
// on an offset, Rows and Tangent mode on a match) could never be set from the panel.
import type { JSX } from 'preact';
import type { PartDoc } from '@ck/part-model';
import { EditorSection as Section } from '@kit/ui';
import { t } from './i18n';
import { Check, Num, Select, type ThinActions } from './FeatureOptions';
import { DEFAULT_PATCH_TOLERANCE, PATCHES, continuitiesFor, continuityOf, fillReached, patchChoice, patchOf, surfaceInfos } from './surfaceRules';

type Wire = Record<string, unknown>;
type Change = (patch: Wire) => void;

/** Thicken: where the wall goes: the side the surface normal points to, the other side, or half each. */
export const THICKEN_SIDES = ['front', 'back', 'both'] as const;

/** The fields these forms draw (the generic editor draws the rest: the sketch and axis pickers, the face and edge picks). */
export function surfaceFormManaged(type: string): Set<string> {
  switch (type) {
    case 'surfaceExtrude': return new Set(['end', 'depth', 'flip']);
    case 'surfaceRevolve': return new Set(['end', 'angle', 'flip']);
    case 'surfaceOffset': return new Set(['surface', 'distance', 'flip', 'keep']);
    case 'matchSurface': return new Set(['continuity', 'scope', 'tangentMode', 'weight']);
    default: return new Set();
  }
}

/** The ends a surface extrude or revolve builds: the kernel reads `mid`; any other value builds the Blind result. */
export const SURFACE_ENDS = ['blind', 'mid'] as const;
export const surfaceEndOf = (eff: Wire): 'blind' | 'mid' => (eff.end === 'mid' ? 'mid' : 'blind');

/** Extruded and Revolved surface: the end (Blind or Mid plane), the depth or angle, and Flip (a mid-plane result has no side to flip). */
export function SurfaceSweepOptions(p: { eff: Wire; change: Change; revolve: boolean }): JSX.Element {
  const { eff, change } = p;
  const end = surfaceEndOf(eff);
  return (
    <Section id={p.revolve ? 'surfaceRevolveEnd' : 'surfaceExtrudeEnd'} title={t('opt.section.extent')}>
      <Select name="end" label={t('opt.end')} value={end} options={SURFACE_ENDS.map((e): [string, string] => [e, t('opt.end.' + e)])} onChange={(v) => change({ end: v, ...(v === 'mid' ? { flip: null } : {}) })} />
      {p.revolve
        ? <Num name="angle" label={t('opt.surface.angle')} value={eff.angle ?? 360} unit="°" onChange={(v) => change({ angle: v })} />
        : <Num name="depth" label={t('opt.surface.depth')} value={eff.depth ?? 10} unit="mm" onChange={(v) => change({ depth: v })} />}
      {end === 'blind' ? <Check name="flip" label={t('opt.surface.flip')} value={eff.flip === true} onChange={(v) => change({ flip: v ? true : null })} /> : null}
    </Section>
  );
}

/** Offset surface: the surface body (or the picked faces, drawn by the generic editor), the distance, the side and whether the source stays. */
export function OffsetSurfaceOptions(p: { eff: Wire; change: Change; doc: PartDoc | null }): JSX.Element {
  const { eff, change } = p;
  const id = typeof eff.id === 'string' ? eff.id : undefined;
  const src = typeof eff.surface === 'string' ? eff.surface : '';
  const all = surfaceInfos(p.doc, id).map((s): [string, string] => [s.id, s.name]);   // the name already carries the id: "Planar (P1)"
  const list = src && !all.some(([v]) => v === src) ? [[src, src] as [string, string], ...all] : all;
  return (
    <Section id="surfaceOffset" title={t('opt.section.offsetSurface')}>
      {src ? <Select name="surface" label={t('opt.offsetSurface.surface')} value={src} options={list} onChange={(v) => change({ surface: v })} /> : null}
      <Num name="distance" label={t('opt.offsetSurface.distance')} value={eff.distance ?? 1} unit="mm" onChange={(v) => change({ distance: v })} />
      <Check name="flip" label={t('opt.offsetSurface.flip')} value={eff.flip === true} onChange={(v) => change({ flip: v ? true : null })} />
      {src ? <Check name="keep" label={t('opt.offsetSurface.keep')} value={eff.keep !== false} onChange={(v) => change({ keep: v ? null : false })} /> : null}
    </Section>
  );
}

export const MATCH_CONTINUITIES = ['G0', 'G1', 'G2', 'G3'] as const;
export const MATCH_TANGENT_MODES = ['keepParam', 'project'] as const;
const RANK = (g: unknown): number => MATCH_CONTINUITIES.indexOf(g as never);

/** What a match reached, from the regen marker `{matchSurface: {continuity, reached, measured}}`; null without one. */
export function matchReadout(marker: Record<string, unknown> | null | undefined): { asked: string; reached: string; short: boolean; gap: number | null; angle: number | null } | null {
  const m = marker?.matchSurface as { continuity?: unknown; reached?: unknown; measured?: { gap?: unknown; angle?: unknown } } | undefined;
  if (!m || typeof m.reached !== 'string' || typeof m.continuity !== 'string') return null;
  const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  return { asked: m.continuity, reached: m.reached, short: RANK(m.reached) < RANK(m.continuity), gap: n(m.measured?.gap), angle: n(m.measured?.angle) };
}

/** Match surface: the continuity, how many rows of the net may move (blank: the fewest the level needs), the tangent mode, and what was reached. */
export function MatchSurfaceOptions(p: { eff: Wire; change: Change; actions?: ThinActions }): JSX.Element {
  const { eff, change } = p;
  const cont = RANK(eff.continuity) >= 0 ? String(eff.continuity) : 'G2';
  const mode = eff.tangentMode === 'project' ? 'project' : 'keepParam';
  const r = matchReadout(p.actions?.marker?.(String(eff.id ?? '')));
  const fmt = (v: number): string => (Math.abs(v) < 1e-4 ? '0' : String(Math.round(v * 1000) / 1000));
  return (
    <Section id="matchSurface" title={t('opt.section.match')} help={t('opt.match.help')}>
      <Select name="continuity" label={t('opt.match.continuity')} value={cont} options={MATCH_CONTINUITIES.map((c): [string, string] => [c, t('ui.editor.value.matchSurface.continuity.' + c)])} onChange={(v) => change({ continuity: v })} />
      <Num name="scope" label={t('opt.match.scope')} value={eff.scope ?? ''} unit="" plain allowEmpty onChange={(v) => change({ scope: v === '' ? null : v })} />
      <Select name="tangentMode" label={t('opt.match.tangentMode')} value={mode} options={MATCH_TANGENT_MODES.map((m): [string, string] => [m, t('ui.editor.value.matchSurface.tangentMode.' + m)])} onChange={(v) => change({ tangentMode: v === 'keepParam' ? null : v })} />
      {r ? (
        <div class={'fedit-note' + (r.short ? ' fedit-warn' : '')} role="status" data-note="matchReached">
          {t(r.short ? 'opt.match.short' : 'opt.match.reached', { reached: r.reached, asked: r.asked, gap: r.gap === null ? '?' : fmt(r.gap), angle: r.angle === null ? '?' : fmt(r.angle) })}
        </div>
      ) : null}
    </Section>
  );
}

/** Fill: the patch kind, the continuity a patch of that kind can reach, its tolerance and Merge. */
export function FillOptions(p: { eff: Wire; change: Change; actions?: ThinActions }): JSX.Element {
  const { eff, change } = p;
  const patch = patchOf(eff);
  const nSided = patch === 'nSided';
  // Fairing and guide strength are not offered: the kernel builds the same patch for every value (warning fillFairingIgnored).
  // A single face is planar or ruled, so it is tangent only where its neighbours are flat with it: G1 to G3 are shown off with the reason.
  const singleWhy = t('opt.fill.singleOnlyG0');
  const options = continuitiesFor(patch).map((c): [string, string] | [string, string, string] => (nSided || c === 'G0' ? [c, t('opt.fill.continuity.' + c)] : [c, t('opt.fill.continuity.' + c), singleWhy]));
  const reached = fillReached(p.actions?.marker?.(String(eff.id ?? '')));
  return (
    <Section id="fill" title={t('opt.section.fill')} help={nSided ? t('opt.fill.nSidedNote') : undefined}>
      <Select name="patch" label={t('opt.fill.patch')} value={patch} options={PATCHES.map((x): [string, string] => [x, t('opt.fill.patch.' + x)])} onChange={(v) => change(patchChoice(eff, v === 'nSided' ? 'nSided' : 'single'))} />
      <Select name="continuity" label={t('opt.fill.continuity')} value={continuityOf(eff)} options={options} onChange={(v) => change({ continuity: v })} />
      {reached ? <div class="fedit-note fedit-warn" role="status" data-note="fillReached">{t('opt.fill.reached', { asked: reached.asked, reached: reached.reached, angle: reached.angle })}</div> : null}
      {nSided ? <Num name="patchTolerance" label={t('opt.fill.patchTolerance')} value={eff.patchTolerance ?? DEFAULT_PATCH_TOLERANCE} unit="mm" plain onChange={(v) => change({ patchTolerance: v })} /> : null}
      <Check name="merge" label={t('opt.fill.merge')} value={eff.merge !== false} onChange={(v) => change({ merge: v })} />
    </Section>
  );
}
