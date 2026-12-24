import { useEffect, useRef, useState } from 'preact/hooks';
import { loadCollapsed, rememberCollapsed } from './EditorSection';
import { Fragment, type ComponentChildren, type JSX } from 'preact';
import { t } from './i18n';
import { fieldsOf, type Field } from './Inspector';
import { Icon, featureIconName } from './icons';
import { ExprInput } from './ExprInput';
import { fmtNum, isExprValue } from './expr';
import { textAttrs } from './keypad';
import { ProblemBadge, type Problem } from './ProblemBadge';
import { ChipList, type ChipItem } from './ChipList';
import { RefHoverContext } from './RefHover';

export interface Section {
  id: string;
  title: string;
  fields: Field[];
}

interface FeatureLike {
  type?: string;
  name?: string;
  [k: string]: unknown;
}

const GROUPS: Record<string, Record<string, string[]>> = {
  extrude: { profile: ['sketch'], operation: ['op', 'end', 'depth', 'flip'] },
  revolve: { profile: ['sketch'], axis: ['axis'], operation: ['op', 'angle', 'flip'] },
  sweep: { profile: ['sketch'], path: ['path'], operation: ['op'] },
  loft: { profile: ['sections'], operation: ['op'] },
  fillet: { edges: ['edges'], operation: ['radius'] },
  chamfer: { edges: ['edges'], operation: ['distance', 'angle'] },
  shell: { faces: ['faces'], operation: ['thickness', 'outward', 'inside'] },
  draft: { faces: ['faces'], reference: ['neutral'], operation: ['angle', 'flip'] },
  moveFace: { faces: ['faces'] },
  pressPull: { faces: ['faces'] },
  deleteFace: { faces: ['faces'] },
  hole: { profile: ['sketch'], operation: ['kind', 'diameter', 'end', 'depth', 'tip', 'flip'] },
  lpattern: { seeds: ['seeds'], operation: ['count', 'spacing', 'reverse'] },
  cpattern: { seeds: ['seeds'], operation: ['count', 'angle', 'equal', 'reverse'] },
  curvepattern: { seeds: ['seeds'] },
  plane: { operation: ['mode', 'offset', 'angle', 'flip'] },
  rib: { profile: ['sketch'], operation: ['thickness', 'flip'] },
  lip: { faces: ['faces'], edges: ['edges'], operation: ['kind', 'width', 'height'] },
  mirror: { seeds: ['seeds'], operation: ['plane', 'body'] },
  helix: { profile: ['sketch'], operation: ['definedBy', 'pitch', 'revolutions', 'height', 'startAngle', 'leftHand', 'reverse'] },
  pipeCut: { faces: ['faces'], edges: ['edges'], operation: ['radius'] },
  torus: { operation: ['op', 'majorRadius', 'minorRadius'] },
  pipe: { path: ['path'], operation: ['op', 'radius', 'wall'] },
  coil: { operation: ['op', 'radius', 'wireRadius', 'pitch', 'revolutions', 'height', 'leftHand'] },
  boundingSolid: { operation: ['padding'] },
  dome: { faces: ['face'], operation: ['height'] },
  projectCurve: { source: ['sketch', 'curve'], faces: ['faces'], operation: ['method', 'alongAxis', 'around', 'rotation', 'flip', 'entities'] },
  wrap: { profile: ['sketch'], faces: ['face'], operation: ['op', 'depth'], placement: ['alongAxis', 'around', 'rotation', 'flip'], options: ['method', 'taper', 'tolerance'] },
  splitLine: { faces: ['faces'], operation: ['plane', 'offset', 'flip'] },
  surfaceOffset: { faces: ['faces'], operation: ['distance', 'flip', 'keep'] },
  deleteBody: { operation: ['mode'] },
  trimSurface: { operation: ['surface', 'toolSurface', 'plane', 'mutual', 'flip'] },
  knit: { surfaces: ['surfaces'], operation: ['solid'] },
  fill: { edges: ['edges'], operation: ['continuity', 'fairing', 'merge'] },
  extend: { edges: ['edges'], operation: ['distance'] },
  importStep: { body: ['body'] },
  surfacePlanar: { profile: ['sketch'] },
  surfaceExtrude: { profile: ['sketch'] },
  surfaceRevolve: { profile: ['sketch'], axis: ['axis'] },
  thicken: { surfaces: ['surface', 'surfaces'], operation: ['thickness', 'side', 'op'] },
  baseFlange: { profile: ['sketch'] },
  contourFlange: { profile: ['sketch'] },
  edgeFlange: { edges: ['edges'] },
  hem: { edges: ['edges'] },
  sheetCut: { profile: ['sketch'] },
};

/** Fields the editor does not offer: the STEP data of an imported body is replaced by importing again, not by typing. */
/** The fields a Project curve takes only when its method is Wrap, with their defaults. */
const WRAP_CURVE_DEFAULTS: Record<string, unknown> = { alongAxis: 0, around: 0, rotation: 0, flip: false };
const HIDDEN: Record<string, string[]> = { importStep: ['blob', 'step'] };
/** Never fields of the form, for any type: the tree's Suppress and Rename do these. */
const HIDDEN_ALWAYS = ['suppressed', 'name', 'group'];

const FIELD_LABELS: Record<string, string> = {
  sketch: 'Profile sketch',
  axis: 'Axis',
  path: 'Path',
  op: 'Operation',
  end: 'End condition',
  depth: 'Depth',
  flip: 'Flip direction',
  angle: 'Angle',
  radius: 'Radius',
  distance: 'Distance',
  thickness: 'Thickness',
  inside: 'Flip inside',
  neutral: 'Neutral plane',
  edges: 'Edges',
  faces: 'Faces',
  seeds: 'Features to repeat',
  sections: 'Sections',
  body: 'Body name',
  mode: 'Mode', offset: 'Offset', plane: 'Plane', base: 'Base', toolSurface: 'Tool surface', surface: 'Surface', surfaces: 'Surfaces',
  pitch: 'Pitch', revolutions: 'Revolutions', startAngle: 'Start angle', definedBy: 'Defined by', width: 'Width', height: 'Height',
  majorRadius: 'Ring radius', minorRadius: 'Tube radius', wireRadius: 'Wire radius', wall: 'Wall', padding: 'Padding', leftHand: 'Left hand', keep: 'Keep the source', face: 'Face', start: 'Start from',
};

/** Fields whose value is one of a few words, shown as a dropdown (the current value is always kept in the list). */
export const ENUMS: Record<string, string[]> = {
  op: ['add', 'cut'],
  end: ['blind', 'through', 'throughBoth', 'upToNext'],
  'plane.mode': ['offset', 'angle', 'perpendicular', 'mid'],   // what the kernel builds; a plane that holds another value (an older file) keeps it in the list
  'surfaceExtrude.end': ['blind', 'mid'],   // through, both ways and up to next silently build the Blind result for a surface
  'surfaceRevolve.end': ['blind', 'mid'],
  'deleteBody.mode': ['delete', 'keep'],
  'matchSurface.continuity': ['G0', 'G1', 'G2', 'G3'],
  'matchSurface.tangentMode': ['keepParam', 'project'],
  'hingeLine.direction': ['valley', 'mountain'],
  'hingeLine.position': ['start', 'centerline', 'end'],
  'sheetRules.kind': ['metal', 'printedHinge'],
  'sheetRules.hingeShape': ['vShape', 'round'],
  'deleteFace.mode': ['delete', 'heal'],   // Delete leaves the gap open; Heal closes it from the neighbouring faces ('fill' still answers notImplemented)
  'moveFace.mode': ['offset'],   // a translate needs a vector the form cannot enter (the triball writes it); the value a file holds stays listed
  definedBy: ['pitchRevs', 'heightRevs', 'heightPitch'],
  'lip.kind': ['lip', 'groove'],
  'knurlBand.pattern': ['diamond', 'pyramid'],
  side: ['front', 'back', 'both'],
  'wrap.method': ['auto', 'wrap'],   // 'project' is not built yet (wrapFaceUnsupported); a file that holds it keeps it shown
  'projectCurve.method': ['project', 'wrap'],
};
const UNITS: Record<string, string> = {
  depth: 'mm', pitch: 'mm', startAngle: '°', majorRadius: 'mm', minorRadius: 'mm', wireRadius: 'mm', wall: 'mm', padding: 'mm', height: 'mm', radius: 'mm', distance: 'mm', thickness: 'mm', diameter: 'mm', spacing: 'mm', offset: 'mm', angle: '°', alongAxis: 'mm', around: '°', rotation: '°', taper: '°',
};
/** Whole-number fields (a count): their phone keypad is the digit pad. */
const INTEGER_FIELDS = new Set(['count', 'count1', 'count2', 'sides', 'turns', 'segments', 'teeth', 'instances']);
/** 'threePoints' -> 'Three points': the last-resort label for an enum value that has no catalogue entry. */
export const humanise = (v: string): string => {
  const s = v.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const warned = new Set<string>();
/** Label for an enum value: catalogue key `ui.editor.value.<enumKey>.<value>`; never the raw value (humanised + one dev warning). */
export function enumLabel(enumKey: string, v: string): string {
  const key = `ui.editor.value.${enumKey}.${v}`;
  const out = t(key, undefined, '\u0000');
  if (out !== '\u0000') return out;
  if (!warned.has(key)) {
    warned.add(key);
    if (typeof console !== 'undefined') console.warn(`[i18n] missing enum label: ${key}`);
  }
  return humanise(v);
}

/** What a reference plane needs when its mode is chosen, beyond the base: Angle an axis (X) and 30 degrees, Perpendicular an axis, Midplane a second plane. Only what is not set. */
export function planeModeDefaults(mode: string, eff: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const axis = mode === 'angle' || mode === 'perpendicular';
  if (axis && !eff.axis) out.axis = { kind: 'axis', axis: 'x' };
  if (mode === 'angle' && (eff.angle === undefined || eff.angle === null || eff.angle === '')) out.angle = 30;
  if (mode === 'mid' && !eff.base2) out.base2 = { kind: 'std', id: (eff.base as { kind?: string; id?: string } | undefined)?.id === 'top' ? 'front' : 'top' };
  return out;
}

const REFERENCE_FIELDS = new Set(['sketch', 'axis', 'path', 'neutral', 'plane']);
/** Fields holding a list of references (edges, faces, features); filled from the viewport selection. */
export const LIST_FIELDS = new Set(['edges', 'faces', 'seeds', 'surfaces']);
/** Fields holding one geometry reference object ({kind:'face',id}, {kind:'std',id}, ...): shown as text, set with Pick. */
export const GEOM_FIELDS = new Set(['neutral', 'plane']);
export const geomText = (v: unknown): string => {
  if (typeof v === 'string') return v;
  const o = v as { kind?: string; id?: string; axis?: string } | null;
  return o && typeof o === 'object' ? [o.kind, o.id ?? o.axis].filter(Boolean).join(' ') : '';
};

/** One edge pick: its two faces, or (sheet metal) a role such as `P2.tip`, a ring edge of a panel, or a point. */
function edgeText(e: unknown): string {
  if (typeof e === 'string') return e;
  if (Array.isArray(e)) return e.map((v) => fmtNum(v, 2)).join(', ');
  const o = (e ?? {}) as { faces?: string[]; role?: string; edge?: number; panel?: number; at?: unknown };
  if (o.faces) return o.faces.join('|');
  if (typeof o.role === 'string') return o.role;
  if (typeof o.edge === 'number') return typeof o.panel === 'number' ? `P${o.panel} edge ${o.edge}` : `edge ${o.edge}`;
  if (Array.isArray(o.at)) return o.at.map((v) => fmtNum(v, 2)).join(', ');   // an edge named by a point on it (an import)
  return '';
}

/** What an edge chip says: the feature it belongs to and its number ("Extrude 1 edge 2"), never the face ids (those are the tooltip). */
function edgeChipName(e: unknown, index: number, featureName?: (id: string) => string | undefined): string {
  const o = (e ?? {}) as { faces?: string[] };
  if (!Array.isArray(o.faces)) return edgeText(e);   // a role (P2.tip), a panel edge or a point names the edge itself: keep it
  const owner = typeof o.faces?.[0] === 'string' ? o.faces[0].split('.')[0] : '';
  const name = owner && featureName ? featureName(owner) : undefined;
  return name ? t('ui.editor.edgeChip.of', { name, n: String(index + 1) }, `${name} edge ${index + 1}`) : t('ui.editor.edgeChip', { n: String(index + 1) }, `Edge ${index + 1}`);
}

/** What a face chip says: the feature it belongs to and its number ("Plate face 2"); the face id is the tooltip. */
function faceChipName(id: string, index: number, featureName?: (id: string) => string | undefined): string {
  const owner = id.split('.')[0] ?? '';
  const name = owner && featureName ? featureName(owner) : undefined;
  return name ? t('ui.editor.faceChip.of', { name, n: String(index + 1) }) : t('ui.editor.faceChip', { n: String(index + 1) });
}

/** The text shown in a list field: edge refs by their two faces, everything else by name. */
export function listText(path: string, value: unknown): string {
  if (!Array.isArray(value)) return '';
  if (path === 'edges') return value.map(edgeText).join(', ');
  return value.join(', ');
}

function labelOf(field: Field, type?: string): string {
  // a label for this feature type first ("Faces to remove" for a Shell), then the field's general one
  if (type) { const own = t(`ui.editor.field.${type}.${field.path}`, undefined, '\u0000'); if (own !== '\u0000') return own; }
  const key = 'ui.editor.field.' + field.path;
  const text = t(key, undefined, FIELD_LABELS[field.path] ?? field.path);
  return text;
}

function kindOf(field: Field): Field['kind'] {
  if (REFERENCE_FIELDS.has(field.path)) return 'text';
  return field.kind;
}

/** Group a feature's primitive fields into ordered, titled sections. */
export function sectionsOf(feature: FeatureLike | null): Section[] {
  if (!feature) return [];
  const wrapping = feature.type === 'projectCurve' && feature.method === 'wrap';
  // Project curve: the wrap-only fields show for the wrap method, and the projection-only ones are left out of it (the kernel does not read them)
  // Helix: of pitch, revolutions and height only the two the "Defined by" choice uses are shown (the third is not read, so editing it would do nothing)
  const helixUnused = feature.type === 'helix' ? ({ pitchRevs: 'height', heightRevs: 'pitch', heightPitch: 'revolutions', pitchHeight: 'revolutions', revsHeight: 'pitch' } as Record<string, string>)[String(feature.definedBy ?? 'pitchRevs')] : undefined;
  const hidden = [...HIDDEN_ALWAYS, ...(HIDDEN[feature.type ?? ''] ?? []), ...(wrapping ? ['direction', 'procedural', 'along', 'curves', 'gapTolerance', 'curve'] : []), ...(helixUnused ? [helixUnused] : [])];
  const all = fieldsOf(feature as Record<string, unknown>).filter((f) => !hidden.includes(f.path));
  if (feature.type === 'projectCurve' && feature.method === undefined) all.push({ path: 'method', label: 'method', kind: 'text', value: 'project' });
  // a Pipe is made solid (no wall key): the Wall field is there to make it hollow, empty meaning solid
  if (feature.type === 'pipe' && feature.wall === undefined) all.push({ path: 'wall', label: 'wall', kind: 'number', value: '' });
  for (const path of LIST_FIELDS) {
    const v = feature[path];
    if (Array.isArray(v)) all.push({ path, label: path, kind: 'list', value: listText(path, v) });
  }
  for (const path of GEOM_FIELDS) {
    const v = feature[path];
    if (feature.type !== 'sketch' && v && typeof v === 'object') all.push({ path, label: path, kind: 'text', value: geomText(v) });
  }
  const groups = GROUPS[feature.type ?? ''] ?? {};
  const used = new Set<string>();
  const out: Section[] = [];
  for (const [groupId, paths] of Object.entries(groups)) {
    const fields = all.filter((f) => paths.includes(f.path));
    for (const f of fields) used.add(f.path);
    if (fields.length === 0) continue;
    const title = t('ui.editor.section.' + groupId, undefined, groupId.charAt(0).toUpperCase() + groupId.slice(1));
    out.push({ id: groupId, title, fields });
  }
  const rest = all.filter((f) => !used.has(f.path));
  if (rest.length > 0) {
    out.push({ id: 'other', title: t('ui.editor.section.other', undefined, 'Other'), fields: rest });
  }
  return out;
}

/** What a per-feature options form (apps/cad FeatureOptions.tsx) is given: the feature with the draft applied, a patch function (null removes a field) and the pick state. */
export interface OptionsArgs {
  eff: Record<string, unknown>;
  change(patch: Record<string, unknown>): void;
  pickingPath?: string | null;
  onPickRequest?(path: string): void;
}
/** The form to draw and the generic fields it replaces (hidden from the generic sections). */
export interface OptionsResult { hide: Set<string>; node: JSX.Element;
  /** Draw the form before this generic section (e.g. 'operation': a pattern's axis before its count), not after all of them. */
  before?: string }

/** Whether an Enter key press inside the editor accepts the feature: not on a select (Enter there picks an option) or a button (it clicks itself) or a multi-line box, unless Ctrl / Cmd is held. */
export function enterConfirms(e: { ctrlKey?: boolean; metaKey?: boolean; target?: EventTarget | null }): boolean {
  if (e.ctrlKey || e.metaKey) return true;
  const tag = (e.target as HTMLElement | null)?.tagName;
  return tag !== 'SELECT' && tag !== 'BUTTON' && tag !== 'TEXTAREA';
}

export function FeatureEditor(p: {
  feature: FeatureLike | null;
  onDraft(next: Record<string, unknown>): void;
  onConfirm(next: Record<string, unknown>): void;
  onCancel(): void;
  onPickRequest?(path: string): void;
  /** Groups of the `edges` list that are one picked item (a tangent run): each group is the indices of its edges. The list then shows one
   *  chip per group (labelled with its edge count when it holds more than one) and the chip's x takes the whole group out. */
  edgeRuns?(edges: unknown[]): number[][] | null;
  /** The pointer is over an edge chip (the reference it stands for) or left it (null): the app lights that edge in the view. */
  onChipHover?(ref: unknown | null, group?: unknown[]): void;
  /** The pointer, the keyboard focus or a tap is on one reference of a field of the card (a face, a body, a vertex, a sketch, a path ... or null when it leaves):
   *  the app lights it in the view like a model hover. `path` is the field. */
  onRefHover?(path: string, item: unknown | null): void;
  /** Whether a reference of a field no longer resolves (a broken name): its chip then shows as broken and nothing is lit. */
  refBroken?(path: string, item: unknown): boolean;
  pickingPath?: string | null;
  picked?: { path: string; value: unknown } | null;
  /** A patch the app applies to the draft once per `seq` (the depth arrow in the viewport sets `depth` and maybe `flip`). */
  inject?: { seq: number; patch: Record<string, unknown> } | null;
  /** Shown in the header between the title and the confirm button (the app's help button). */
  headExtra?: ComponentChildren;
  /** Preview failure hint; the viewport keeps the last good mesh while it shows. */
  hint?: string | null;
  /** Replaces the plain hint when the app has something richer to show (the failure card). */
  diag?: JSX.Element | null;
  /** The display name of a feature by id (for chips: "Extrude 1 edge 2" instead of the face ids). */
  featureName?: (id: string) => string | undefined;
  /** What is wrong with the edit, one entry per cause: the alert icon beside the title lists them in a popover (hover, focus, or a tap). */
  problems?: readonly Problem[];
  /** Raised by the app when the user's confirm was refused: opens the problem popover. */
  openProblems?: number;
  /** The kernel is still answering: the icon shows a checking state, not the last answer. */
  checking?: boolean;
  /** `neutral`: the hint under the fields is guidance (nothing picked yet), not an error. */
  hintTone?: 'neutral' | 'error';
  /** The draft breaks the model: Confirm is greyed with this tooltip and only applies while Shift is held. */
  okBlocked?: string | null;
  /** A phone: the values (Depth, Cut or Add ...) come first, and a section that only picks things already picked (the profile, the edges) folds into one line after them. */
  compact?: boolean;
  /** The closed shapes of the feature's sketch (extrude, revolve): checkboxes choose which ones are used. Fewer than two: no list.
   *  `byDefault: false` marks a shape the kernel leaves out when the feature names no `regions` (a hole): it shows unticked then. */
  shapes?: Array<{ id: string; label: string; byDefault?: boolean }>;
  /** The pointer is over a shape's row (or left it: null), so the app can light it up in the view. */
  onShapeHover?(id: string | null): void;
  /** Optional form for the feature's options (end conditions, chamfer type...); its fields replace the generic ones. */
  options?(a: OptionsArgs): OptionsResult | null;
  /** Extra content under the fields (an inserted part: the button that opens its own features). */
  extra?: JSX.Element | null;
}): JSX.Element {
  const feature = p.feature;
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [problemPoke, setProblemPoke] = useState(0);   // a click on the greyed confirm button opens the problem popover
  const seenInject = useRef(p.inject?.seq ?? 0);
  const seenPicked = useRef<unknown>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(loadCollapsed);

  if (!feature) {
    return (
      <div class="fedit empty">
        <div class="fedit-hint">{t('ui.editor.empty', undefined, 'No feature selected.')}</div>
      </div>
    );
  }

  const featureId = feature.id;
  const shapes = (feature.type === 'extrude' || feature.type === 'revolve' || feature.type === 'sheetCut') ? (p.shapes ?? []) : [];
  const current = (draft.regions !== undefined ? draft.regions : feature.regions) as string[] | null | undefined;
  const defaultShapes = shapes.filter((s) => s.byDefault !== false).map((s) => s.id);
  const checkedShapes = new Set(Array.isArray(current) ? shapes.filter((s) => current.includes(s.id)).map((s) => s.id) : defaultShapes);
  /** The default ticks (every shape but the holes) mean no `regions` field at all, which is null in the draft. Any other set is
   *  listed, so every box ticked fills the holes. */
  const toggleShape = (id: string): void => {
    const next = new Set(checkedShapes);
    if (next.has(id)) next.delete(id); else next.add(id);
    if (!next.size) return;
    const isDefault = next.size === defaultShapes.length && defaultShapes.every((x) => next.has(x));
    apply('regions', isDefault ? null : shapes.filter((s) => next.has(s.id)).map((s) => s.id));
  };
  const eff: Record<string, unknown> = { ...feature, ...draft };
  for (const k of Object.keys(eff)) if (eff[k] === null) delete eff[k];
  const opts = p.options?.({ eff, change: (patch) => apply2(patch), pickingPath: p.pickingPath, onPickRequest: p.onPickRequest }) ?? null;
  // a helix: which of pitch / revolutions / height show follows the draft's "Defined by", not the saved one
  const sections = sectionsOf(feature.type === 'projectCurve' || feature.type === 'helix' ? (eff as FeatureLike) : feature).map((sec) => ({ ...sec, fields: sec.fields.filter((f) => !opts?.hide.has(f.path)) })).filter((sec) => sec.fields.length > 0);
  const PICK_PATHS = new Set(['face', 'body', 'surface', 'surfaces']);
  const filled = (f: Field): boolean => { const v = draft[f.path] ?? f.value; return Array.isArray(v) ? v.length > 0 : v !== '' && v !== undefined && v !== null; };
  /** Folded on a phone: it only picks, everything in it is picked, and the pick is not what is being asked for right now. */
  const folded = (sec: { id: string; fields: Field[] }): boolean => !!p.compact && sec.id !== 'operation' && sec.fields.every((f) => (REFERENCE_FIELDS.has(f.path) || PICK_PATHS.has(f.path) || f.kind === 'list') && filled(f) && p.pickingPath !== f.path);
  const ordered = p.compact ? [...sections.filter((s) => !folded(s)), ...sections.filter(folded)] : sections;
  const isClosed = (sec: { id: string; fields: Field[] }): boolean => collapsed[sec.id] ?? folded(sec);
  const summary = (sec: { fields: Field[] }): string => sec.fields.map((f) => { const v = draft[f.path] ?? f.value; return Array.isArray(v) ? String(v.length) : String(v); }).filter(Boolean).join(', ');
  const shownType = typeof eff.type === 'string' ? eff.type : feature.type;   // a draft that converts the feature (Press Pull: Offset <-> Straight) is titled by what it will be
  // "Torus — Torus" says nothing: the name shows only when it is not just the type's own label
  const typeLabel = t('feature.' + shownType, undefined, shownType ?? '');
  const title = typeLabel + (feature.name && feature.name.trim() !== typeLabel ? ` — ${feature.name}` : '');

  const apply = (path: string, value: unknown): void => {
    let next: Record<string, unknown> = { ...draft, [path]: value };
    // Pipe wall: blank or zero means solid, which is no wall at all
    if (feature.type === 'pipe' && path === 'wall' && (value === '' || value === 0)) next = { ...next, wall: null };
    // Project curve: choosing Wrap brings the wrap fields with their defaults; going back to Project takes them out
    if (feature.type === 'projectCurve' && path === 'method') {
      for (const [k, v] of Object.entries(WRAP_CURVE_DEFAULTS)) {
        if (value === 'wrap') { if (eff[k] === undefined) next = { ...next, [k]: v }; } else if (feature[k] !== undefined || draft[k] !== undefined) next = { ...next, [k]: null };
      }
    }
    // Reference plane: choosing a mode brings the inputs it needs with defaults (an axis, an angle, a second plane), so the plane builds at once
    if (feature.type === 'plane' && path === 'mode' && typeof value === 'string') next = { ...next, ...planeModeDefaults(value, { ...eff, ...next }) };
    setDraft(next);
    p.onDraft(next);
  };

  const apply2 = (patch: Record<string, unknown>): void => {
    const next = { ...draft, ...patch };
    setDraft(next);
    p.onDraft(next);
  };

  const applyPicked = (path: string, value: unknown): void => {
    const next = { ...draft, [path]: value };
    setDraft(next);
    p.onDraft(next);
  };

  if (p.inject && p.inject.seq !== seenInject.current) {
    seenInject.current = p.inject.seq;
    apply2(p.inject.patch);
  }
  if (p.picked && p.picked !== seenPicked.current) {
    // A picked value arriving through props lands in the draft, once per pick: the pick prop stays set after it, and re-applying it on
    // every render would undo whatever the user then changes in that field (a Shapes checkbox after a click on a region of the view).
    seenPicked.current = p.picked;
    if (p.picked.path === '*') apply2(p.picked.value as Record<string, unknown>);   // one pick that sets several fields
    else if (draft[p.picked.path] !== p.picked.value) applyPicked(p.picked.path, p.picked.value);
  }

  const confirm = (e?: { shiftKey?: boolean }): void => {
    if (p.okBlocked && !e?.shiftKey) { setProblemPoke((n) => n + 1); return; }   // greyed: only Shift forces it; a click shows why instead
    p.onConfirm(draft);
  };
  const cancel = (): void => p.onCancel();
  // Escape cancels the open editor from anywhere on the page, not only while the card has the focus (after a tool-rail click or an edge pick the focus is elsewhere).
  // The card's own handler takes keys from inside it; a text box, an open dialog or a popover that wants the key keeps it.
  const cancelRef = useRef(cancel); cancelRef.current = cancel;
  useEffect(() => {
    const esc = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.('.fedit')) return;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (document.querySelector('dialog[open], [role="dialog"], [role="menu"], [role="listbox"], [popover]:popover-open, .pal-back, .dlg-back')) return;
      e.preventDefault(); cancelRef.current();
    };
    window.addEventListener('keydown', esc, true);   // capture: the page's own Escape handling (it clears the selection) must not take the key first
    return () => window.removeEventListener('keydown', esc, true);
  }, []);

  // a draft opened with nothing picked (Fillet pressed with no selection): the picker is armed, so the next click in the view adds to it
  const armed = useRef<unknown>(null);
  useEffect(() => {
    const f = p.feature as Record<string, unknown> | null;
    const path = f?.type === 'fillet' || f?.type === 'chamfer' ? 'edges' : f?.type === 'shell' || f?.type === 'moveFace' ? 'faces' : null;
    if (!f?.draftNew || !path || armed.current === f.id || p.pickingPath || !Array.isArray(f[path]) || (f[path] as unknown[]).length) return;
    armed.current = f.id; p.onPickRequest?.(path);
  }, [p.feature?.id]);

  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Enter' && enterConfirms(e)) { e.preventDefault(); confirm(e); }
    if (e.key === 'Escape') { e.preventDefault(); cancel(); }
  };

  return (
    <RefHoverContext.Provider value={{ hover: p.onRefHover, broken: p.refBroken }}>
    <div class="fedit" data-feature={featureId} tabIndex={0} onKeyDown={onKey}>
      <div class="fedit-head">
        <Icon name={featureIconName(String(feature.type ?? ''), String((draft.op ?? feature.op) ?? ''))} size={22} class="fedit-icon" />
        <div class={'fedit-title' + (p.problems?.length ? ' bad' : '')} aria-describedby={p.problems?.length || p.checking ? 'fedit-problem' : undefined}>{title}</div>
        <ProblemBadge openSignal={problemPoke + (p.openProblems ?? 0)} problems={p.problems ?? []} checking={p.checking} label={{ problems: (n) => t('ui.editor.problems', { count: n }), checking: t('ui.editor.checking', undefined, 'Checking...'), close: t('ui.editor.problemClose', undefined, 'Close'), details: t('ui.editor.problemDetails', undefined, 'Details'), announce: (n) => t('ui.editor.problemAnnounce', { count: n }) }} />
        {p.headExtra}
        <button type="button" data-testid="feature-ok" class={'fedit-confirm' + (p.okBlocked ? ' blocked' : '')} aria-disabled={p.okBlocked ? true : undefined} onClick={confirm} title={p.okBlocked ?? t('ui.editor.confirm', undefined, 'Confirm')} aria-label={t('ui.editor.confirm', undefined, 'Confirm')}><Icon name="check" size={20} /></button>
        <button type="button" data-testid="feature-cancel" class="fedit-cancel" onClick={cancel} title={t('ui.cancel', undefined, 'Cancel')} aria-label={t('ui.cancel', undefined, 'Cancel')}><Icon name="close" size={20} /></button>
      </div>
      {/* the badge beside the title has every cause; the first is said here too, so a preview that did not take is not mistaken for one that did */}
      {!p.diag && !p.hint && p.problems?.length ? <div class="fedit-hint fedit-hint-top" data-testid="fedit-inline-problem">{[p.problems[0]!.cause, p.problems[0]!.action].filter(Boolean).join(' ')}</div> : null}
      {ordered.map((sec) => (
        <Fragment key={sec.id}>{opts?.before === sec.id ? opts.node : null}
        <div class={'fedit-sec' + (isClosed(sec) ? ' closed' : '')} key={sec.id}>
          <div
            class="fedit-sec-head" role="button" tabIndex={0} aria-expanded={!isClosed(sec)}
            onClick={() => { const next = !isClosed(sec); rememberCollapsed(sec.id, next); setCollapsed((c) => ({ ...c, [sec.id]: next })); }}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); const next = !isClosed(sec); rememberCollapsed(sec.id, next); setCollapsed((c) => ({ ...c, [sec.id]: next })); } }}
          >
            <span class="fedit-sec-title">{sec.title}</span>
            {isClosed(sec) && p.compact ? <span class="fedit-sec-sum">{summary(sec)}</span> : null}
            <Icon name="chevron" size={14} class="fedit-chev" />
          </div>
          {isClosed(sec) ? null : (
            <div class="fedit-sec-fields">
              {sec.fields.map((f) => {
                const value = draft[f.path] ?? f.value;
                const picking = p.pickingPath === f.path;
                const isRef = REFERENCE_FIELDS.has(f.path);
                const isList = f.kind === 'list';
                const isGeom = GEOM_FIELDS.has(f.path);
                const refText = isList ? listText(f.path, draft[f.path] ?? feature[f.path]) : isGeom ? geomText(draft[f.path] ?? feature[f.path]) : String(value);
                const isBool = !isRef && !isList && kindOf(f) === 'boolean';
                const enumKey = ENUMS[`${feature.type}.${f.path}`] ? `${feature.type}.${f.path}` : f.path;
                const enumList = ENUMS[enumKey];
                const enums = !isRef && !isList && typeof value === 'string' && enumList
                  ? (enumList.includes(value) ? enumList : [value, ...enumList]) : null;
                // the edges of a list field show as chips with the count: each chip's x takes that one edge out (a div, not a label:
                // a label forwards a tap on its text to its first button, which would remove an edge)
                // faces (Shell, Draft, Press pull, Delete face ...) show the same way, one chip per face named by its feature
                const listVal = draft[f.path] ?? feature[f.path];
                const faceChips = isList && (f.path === 'faces' || f.path === 'seeds') && Array.isArray(listVal) && listVal.every((x) => typeof x === 'string');
                const seedChips = faceChips && f.path === 'seeds';   // features to repeat: one chip per feature, by its name
                const chips = isList && (f.path === 'edges' || faceChips);
                const items = chips && Array.isArray(listVal) ? listVal as unknown[] : [];
                const runs = chips && !faceChips && p.edgeRuns ? p.edgeRuns(items) : null;
                const groups: number[][] = runs && runs.flat().length === items.length ? runs : items.map((_, i) => [i]);
                const Tag = chips ? 'div' : 'label';
                const listItems = isList && !chips && Array.isArray(draft[f.path] ?? feature[f.path]) ? (draft[f.path] ?? feature[f.path]) as unknown[] : [];
                // a single reference (a face, a body, a sketch, a path ...): the pointer or the focus on its field lights it in the view
                const named = isRef && !isGeom && typeof value === 'string' && value !== '' ? p.featureName?.(value) : undefined;
                const refName = named && named !== value ? named : null;
                const single = !isList && !isGeom && (isRef || PICK_PATHS.has(f.path)) && typeof value === 'string' && value !== '';
                const lit = single && p.onRefHover ? { onMouseEnter: () => p.onRefHover!(f.path, p.refBroken?.(f.path, value) ? null : value), onMouseLeave: () => p.onRefHover!(f.path, null), onFocusCapture: () => p.onRefHover!(f.path, p.refBroken?.(f.path, value) ? null : value), onBlurCapture: () => p.onRefHover!(f.path, null) } : {};
                return (
                  <Tag {...lit} data-broken={single && p.refBroken?.(f.path, value) ? 'true' : undefined} class={'fedit-fld' + (picking ? ' picking' : '') + (isBool ? ' bool' : '') + (isList || isRef ? ' ref' : '')} key={f.path} data-path={f.path}>
                    {isBool ? (
                      <input type="checkbox" checked={Boolean(value)} onChange={(e) => apply(f.path, (e.currentTarget as HTMLInputElement).checked)} />
                    ) : null}
                    {/* an edge list's own count line ("2 edges") already names it under the Edges section title: the label is kept for screen readers only */}
                    <span class={'fedit-fld-label' + (chips ? ' fedit-sr' : '')}>{labelOf(f, feature.type)}</span>
                    {isList ? (
                      <span class="fedit-ref">
                        {chips ? (
                          <span class="fedit-chips">
                            <span class="fedit-chips-head">
                              <span class="fedit-count">{seedChips ? (items.length === 1 ? t('ui.editor.seedCount.one') : t('ui.editor.seedCount', { n: String(items.length) })) : faceChips ? (items.length === 1 ? t('ui.editor.faceCount.one') : t('ui.editor.faceCount', { n: String(items.length) })) : items.length === 1 ? t('ui.editor.edgeCount.one') : t('ui.editor.edgeCount', { n: String(items.length) })}</span>
                              {items.length ? <button type="button" class="fedit-clear" onClick={() => { if (faceChips) p.onRefHover?.(f.path, null); else p.onChipHover?.(null); apply(f.path, []); }}>{t('ui.editor.clearEdges')}</button> : null}
                            </span>
                            {faceChips ? (
                            <ChipList
                              class="fedit-chip-list"
                              items={items.map((x, i): ChipItem => ({ key: String(i), kind: 'ref', ...(p.refBroken?.(f.path, x) ? { broken: true } : {}), title: String(x), label: seedChips ? (p.featureName?.(String(x)) ?? String(x)) : faceChipName(String(x), i, p.featureName) }))}
                              removeLabel={() => t(seedChips ? 'ui.editor.removeSeed' : 'ui.editor.removeFace')}
                              onRemove={(c) => apply(f.path, items.filter((_, j) => String(j) !== c.key))}
                              onHover={(c) => p.onRefHover?.(f.path, c && !c.broken ? items[Number(c.key)] : null)}
                            />
                            ) : (
                            <ChipList
                              class="fedit-chip-list"
                              items={groups.map((g, gi): ChipItem => ({ key: String(g[0]), kind: 'edge', count: g.length, ...(p.refBroken?.('edges', items[g[0]]) ? { broken: true } : {}), title: listText('edges', [items[g[0]]]), label: edgeChipName(items[g[0]], gi, p.featureName) + (g.length > 1 ? ' ' + t('ui.editor.runEdges', { n: String(g.length) }) : '') }))}
                              removeLabel={(c) => (c.count ?? 1) > 1 ? t('ui.editor.removeRun') : t('ui.editor.removeEdge')}
                              onRemove={(c) => { const g = groups.find((x) => String(x[0]) === c.key)!; apply(f.path, items.filter((_, j) => !g.includes(j))); }}
                              onHover={(c) => p.onChipHover?.(c && !c.broken ? items[Number(c.key)] : null, c && !c.broken ? (groups.find((x) => String(x[0]) === c.key) ?? []).map((i) => items[i]) : undefined)}
                            />
                            )}
                          </span>
                        ) : (
                          <>
                            <input {...textAttrs}
                              type="text"
                              value={refText}
                              readonly={picking}
                              onChange={(e) => apply(f.path, (e.currentTarget as HTMLInputElement).value.split(',').map((x) => x.trim()).filter(Boolean))}
                            />
                            {p.onRefHover && listItems.length > 1 && listItems.every((x) => typeof x === 'string') ? (
                              <ChipList
                                class="fedit-chip-list fedit-ref-chips"
                                items={listItems.map((x, i): ChipItem => ({ key: String(i), label: String(x), title: String(x), kind: 'ref', ...(p.refBroken?.(f.path, x) ? { broken: true } : {}) }))}
                                removeLabel={() => t('ui.editor.removeRef')}
                                onRemove={(c) => apply(f.path, listItems.filter((_, j) => String(j) !== c.key))}
                                onHover={(c) => p.onRefHover!(f.path, c && !c.broken ? listItems[Number(c.key)] : null)}
                              />
                            ) : null}
                          </>
                        )}
                        {p.onPickRequest ? (
                          <button type="button" class={'fedit-pick' + (picking ? ' on' : '')} aria-pressed={picking} onClick={() => p.onPickRequest!(f.path)}>
                            {picking ? t('ui.editor.pickDone') : t('ui.editor.pickSelection')}
                          </button>
                        ) : null}
                      </span>
                    ) : isRef ? (
                      <span class="fedit-ref">
                        {/* a feature reference (the profile sketch) shows the feature's name, not its id; the id is the tooltip, and Pick changes it */}
                        {refName ? (
                          <input {...textAttrs} type="text" value={refName} title={value as string} readonly data-ref-name="true" />
                        ) : (
                          <input {...textAttrs}
                            type="text"
                            value={refText}
                            readonly={picking || isGeom}
                            onChange={(e) => apply(f.path, (e.currentTarget as HTMLInputElement).value)}
                          />
                        )}
                        {p.onPickRequest ? (
                          <button type="button" class="fedit-pick" onClick={() => p.onPickRequest!(f.path)}>
                            {t('ui.editor.pick', undefined, 'Pick')}
                          </button>
                        ) : null}
                      </span>
                    ) : isBool ? null : enums ? (
                      <select value={String(value)} onChange={(e) => apply(f.path, (e.currentTarget as HTMLSelectElement).value)}>
                        {enums.map((v) => <option key={v} value={v}>{enumLabel(enumKey, v)}</option>)}
                      </select>
                    ) : kindOf(f) === 'number' || isExprValue(value) ? (
                      <span class="fedit-num">
                        <ExprInput value={value as number | string} label={labelOf(f, feature.type)} unit={UNITS[f.path]} integer={INTEGER_FIELDS.has(f.path)} onValue={(v) => apply(f.path, v)} />
                      </span>
                    ) : (
                      <input {...textAttrs}
                        type="text"
                        value={String(value)}
                        onChange={(e) => apply(f.path, (e.currentTarget as HTMLInputElement).value)}
                      />
                    )}
                    {chips && picking ? <span class="fedit-pick-note">{t(seedChips ? 'ui.editor.pickSeedsNote' : faceChips ? 'ui.editor.pickFacesNote' : 'ui.editor.pickEdgesNote')}</span> : null}
                  </Tag>
                );
              })}
            </div>
          )}
        </div></Fragment>
      ))}
      {feature.type === 'pipeCut' ? <div class="fedit-shapes-note" style={{ padding: "4px 12px 8px" }} data-note="pipeCut">{t('ui.editor.pipeCutNote')}</div> : null}
      {opts && !(opts.before && ordered.some((s) => s.id === opts.before)) ? opts.node : null}
      {shapes.length > 1 ? (
        <div class="fedit-sec">
          <div class="fedit-sec-head"><span class="fedit-sec-title">{t('ui.editor.section.shapes', undefined, 'Shapes')}</span></div>
          <div class="fedit-sec-fields fedit-shapes">
            <span class="fedit-shapes-note">{t('ui.editor.shapes.note', undefined, 'Click regions to choose what to extrude (outer, inner or both).')}</span>
            {shapes.map((sh) => (
              <label key={sh.id} class="fedit-fld bool fedit-shape" data-shape={sh.id} onMouseEnter={() => p.onShapeHover?.(sh.id)} onMouseLeave={() => p.onShapeHover?.(null)}>
                <input type="checkbox" checked={checkedShapes.has(sh.id)} disabled={checkedShapes.has(sh.id) && checkedShapes.size === 1} onChange={() => toggleShape(sh.id)} />
                <span class="fedit-fld-label">{sh.label}</span>
              </label>
            ))}
          </div>
        </div>
      ) : null}
      {p.extra ?? null}
      {p.diag ?? (p.hint ? (p.hintTone === 'neutral' ? <div class="fedit-hint neutral" role="status">{p.hint}</div> : <div class="fedit-hint" role="alert">{p.hint}</div>) : null)}
    </div>
    </RefHoverContext.Provider>
  );
}
