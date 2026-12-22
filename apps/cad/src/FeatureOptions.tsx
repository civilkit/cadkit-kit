// Option forms for extrude / cut, revolve, chamfer, fillet and shell: dropdowns for the end condition, chamfer type and
// fillet profile with the dependent fields shown and hidden as the kernel reads them (rules in featureOptions.ts). It plugs
// into the generic FeatureEditor through its `options` prop, so sketch, axis, edges and faces keep their pick buttons and
// the shape list. Only fields the kernel really reads are offered.
import { featureLabel } from './featureLabels';
import type { ThickenLimit } from './thickenRules';
import { ThickenMax, ThickenSurfaces } from './ThickenPick';
import { cutFromPatch, nextBodyName, opChoiceOf, opChoices, opPatch, targetBodiesOf, targetBodyOf, targetPatch } from './extrudeOp';
import { isValidFrame, makeIndependentConnectorPatch, makeIndependentPlanePatch } from './frozenPose';
import { usedBodyNames } from './bodyOps';
import { useContext, useEffect, useRef, useState } from 'preact/hooks';
import { Fragment, type ComponentChildren, type JSX } from 'preact';
import type { PartDoc } from '@ck/part-model';
import { ChipList, RefHoverContext, EditorSection as Section, ExprInput, Icon, fmtNum, type ChipItem, type OptionsArgs, type OptionsResult, numberAttrs, textAttrs } from '@kit/ui';
import { t } from './i18n';
import { FieldWarn, InfoTip, Readout } from './FieldNotes';
import { featureMemory, remembersType } from './featureMemory';
import {
  CHAMFER_TYPES, FILLET_PROFILES, chamferTypeOf, commonPickFace, endAllowsDraft, endNeedsDepth, endAllowsTwist, endAllowsEndScale, endScaleOf, patchEndScale, endNeedsObject, endOf, endsFor, filletFullRound, filletProfileOf, filletVariable, FULL_ROUND_FACES, managedPaths, patchFilletFullRound, patchTwist, patchTwistCentre, twistCentreOf, twistOf,
  PRESS_CONTINUES, TAPER_TYPES, patchContinue, patchTaperAngle, patchTaperScale, patchTaperType, pressContinueEnabled, pressContinueOf, pressHasContinue, scaleTaperAngle, taperAngleOf, taperScaleOf, taperTypeOf, type PressContinue, type TaperType,
  objectRefChoices, objectRefPatch, objectRefValue, patchChamferType, patchDraft, patchEnd, patchFilletProfile, patchFilletVariable, patchFilletDistances, patchDistance, distancesOf, filletDistances, patchStart,
  planeAxisChoices, planeAxisPatch, planeAxisValue, planeBaseChoices, planeBasePatch, planeBaseValue, planeNeeds, startAllowed, startOf,
  CONNECTOR_ROTATE_PRESETS, connectorAnchorChoices, connectorAnchorPatch, connectorAnchorValue, connectorOffsetOf, connectorRotateZOf, patchConnectorOffset, patchConnectorRotateZ,
  bothWaysOf, cutMissOffers, endHasBothWays, patchBothWays, dir1Of, dir2Of, dir2Offered, patchDirs,
  type ChamferType, type CutBodySide, type EndCondition, type FilletProfile, type FullRoundFace, type StartCondition,
  CORNER_STYLES, chamferRefusal, cornerStyleOf, cornerStyleRefusal, cornerStylePatch, filletRefusal, profileRefusal, type BlendOptionsReply,
} from './optionRules';
import {
  THIN_CORNERS, THIN_ENDS, THIN_SIDES, gapSummary, openProfile, patchThin, patchThinOn, thinOf, type OpenProfile, type ThinCorner, type ThinEnds, type ThinSide,
} from './thinRules';
import { sketchOpenChains } from '@kit/sketch'; import { SideName, SideTags, type TagView } from './BoundarySides';
import { axisChoices, SKETCH_X, SKETCH_Y } from './revolveAxis';
import { rememberRoundPick, roundPickOf, setTangentChain, tangentChainOn } from './roundChain';
import { sheetOptionsFor } from './sheet/SheetOptions';
import { ExtendOptions } from './ExtendOptions';
import { VariableRadii } from './RadiusPoints';
import { loftAutoOrder, loftPointIssue } from './featureCreators'; import { RefOptions } from './RefOptions'; import { BlendExtras } from './BlendExtras'; import { SolidOptions, SolidPlacement } from './SolidPlacement';
import { newNames, targetChoices } from './splitRules';
import { carriesThreads, carryPatch, seedInfos, seedLabel } from './patternThreads';
import {
  clearSkipPatch, lastCopyOf, parseSkip, skipOf, skipText, toggleSkipPatch,
  AXES, DISTANCE_TYPES, ORIENTATIONS, PATH_DISTANCE_TYPES, axisStateOf, dirChoiceOf, dirVectorOf, distanceTypeOf, orientationOf, patchAxisChoice, patchAxisPart, patchDir2, patchDirChoice, patchDirVector, refLabel, vectorIsZero, patchDistanceType, patchStartMode, startModeOf, toChoices, toPatch, toValue,
  type Axis, type DistanceType, type Sfx, type StartMode,
} from './patternRules';
import {
  DEGREE_RANGE, EDIT_METHODS, FREEFORM_FRAMES, OFFSET_IN, PROJECT_ALONG, PROJECT_DIRECTIONS, addableCurves, alongPatch, projectAlongOf, distanceIsZero, hasCurveList, isVec3, normalPatch, offsetInOf, offsetNeedsFace, patchAlong, patchOffsetIn, proceduralNeedsOneFace, proceduralOn, proceduralPatch, curveRefLabel, curveRefs, curvesPatch, degreeOf, degreeOutOfRange, directionOf, edits as ffEdits, editsNeedOneFace,
  entries as curveEntries, entriesPatch, entryFrameOf, faceList, frameOf, keepEndsOn, keepEndsPatch, methodOf, netSize, newEdit, newEntry, parsePoints, patchEntry, patchFrame, patchMethod,
  loftCurveRails, planarOn, planarPatch, planeChoices, planeRef, planeValue, pointsText, retargetSketchCurve, sourceChoices, sourcePatch, sourceValue,
} from './curveRules';
import {
  SPANS, SWEEP_FRAMES, UP_CHOICES, atOn, atPatch, autoSidesPatch, blendNeedsTwoFaces, blendSameFace, capsOffered, capsPatch, flipSide, inputChoices, inputId, inputIsCustom, inputMissing, inputSummary, radiusEnd, radiusEndPatch,
  radiusInvalid, radiusStart, radiusStartPatch, radiusVaries, sameInput, sweepPathChoices, sweepPathPatch, sweepPathValue, type BlendSpan, sidesInForce, sidesOf, spanIsPoint, spanOf, spanPatch, sweepFrameOf, sweepFramePatch, toleranceInvalid, upChoiceOf, upComponentPatch, upIsZero, upPatch, varyPatch, vecPatch,
} from './procSurfaceRules';
import {
  CONTINUITIES, DEFAULT_PATCH_TOLERANCE, FAIRINGS, MAX_STOPS, PATCHES, continuitiesFor, patchChoice, patchOf, THICKEN_AXES, addStop, alongOf, centreLineOf, centreLinePatch, connectorPatch, connectorsOf, continuityOf, curveEntities, fairingOf, guidesPatch, knitIds, loftGuides, loftProfiles, move, nextFree, patchStop, patchThickenAxis, patchThickenVariable, pathOf, pathPatch, removeAt, sweepTwistable, removeStop, replaceAt, stopsOf, thickenAxisOf, thickenVariable,
  sketchInfos, surfaceInfos, sweepGuides, sweepGuidesPatch, tensionOf, tensionPatch, toggleKnit, loftCondition, loftConditionPatch, LOFT_COND_TYPES, LOFT_COND_LIVE, type LoftCond, type CurveRef, type SketchInfo,
} from './surfaceRules';

import {
  BOUNDARY_CONTINUITIES, BOUNDARY_DEFAULTS, boundariesPatch, boundaryReadout, readoutNumber, boundaryNeedsFace, boundaryWrongCount, boundaryOwnFace, magnitudeOf, magnitudePatch, boundaryRefs, continuityOf as boundaryContinuityOf, continuityPatch as boundaryContinuityPatch, neighbourOf, neighbourPatch,
} from './boundaryRules';
import { previewChecking, previewRefused, previewRefusal } from './previewState';
import { enterFitPatch, fitInputs, fitPatch, isFit, suggestFit } from './cellGridFit';
import { CELL_SHAPES, MAX_CELLS, buildSeconds, countProblem, openPercent, areaOf, areaPatch, fillOf, fillPatch, hasTwoSizes, isThrough as cellThrough, markerOf as cellMarkerOf, shapePatch as cellShapePatch, sizeOf as cellSizeOf, sizePatch as cellSizePatch, spacingOf, spacingPatch, type CellShape } from './cellGrid';

type Wire = Record<string, unknown>;
type Change = (patch: Wire) => void;

/** options are [value, label] or [value, label, reason]: a reason greys the option out and shows as its tooltip. */
export function Select(p: { name: string; label: string; value: string; options: Array<[string, string] | [string, string, string]>; disabled?: boolean; why?: string; onChange(v: string): void }): JSX.Element {
  return (
    <label class="fedit-fld" data-path={p.name} title={p.why || undefined}>
      <span class="fedit-fld-label">{p.label}</span>
      <select value={p.value} disabled={p.disabled} onChange={(e) => p.onChange((e.currentTarget as HTMLSelectElement).value)}>
        {p.options.map(([v, l, why]) => <option key={v} value={v} disabled={!!why && v !== p.value} title={why || undefined}>{why ? `${l} (${t('opt.fillet.unavailable')})` : l}</option>)}
      </select>
    </label>
  );
}

export function Num(p: { name: string; label: string; value: unknown; unit: string; plain?: boolean; allowEmpty?: boolean; onChange(v: number | string): void }): JSX.Element {
  return (
    <label class="fedit-fld" data-path={p.name}>
      <span class="fedit-fld-label">{p.label}</span>
      <span class="fedit-num">
        <ExprInput value={typeof p.value === 'number' || typeof p.value === 'string' ? p.value : ''} unit={p.unit} label={p.label} plain={p.plain} allowEmpty={p.allowEmpty} onValue={p.onChange} />
      </span>
    </label>
  );
}

export function Check(p: { name: string; label: string; value: unknown; disabled?: boolean; why?: string; onChange(v: boolean): void }): JSX.Element {
  return (
    <label class="fedit-fld bool" data-path={p.name} title={p.why || undefined}>
      <input type="checkbox" disabled={p.disabled} checked={Boolean(p.value)} onChange={(e) => p.onChange((e.currentTarget as HTMLInputElement).checked)} />
      <span class="fedit-fld-label">{p.label}</span>
    </label>
  );
}

/** A To object / From object reference: a list of the planes (and, for an end, the named bodies) headed by what is picked
 *  now, and a Pick button that takes a face, corner or body from the view. */
function ObjectRefField(p: { name: string; label: string; value: unknown; doc: PartDoc | null; selfId: string; bodies: boolean; picking: boolean; onPick?(path: string): void; onChange(ref: Wire): void }): JSX.Element {
  const options = objectRefChoices(p.doc, p.selfId, p.value, p.bodies);
  return (
    <label class={'fedit-fld ref' + (p.picking ? ' picking' : '')} data-path={p.name}>
      <span class="fedit-fld-label">{p.label}</span>
      <span class="fedit-ref">
        <select value={objectRefValue(p.value)} onChange={(e) => { const r = objectRefPatch((e.currentTarget as HTMLSelectElement).value); if (r) p.onChange(r); }}>
          {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        {p.onPick ? <button type="button" class={'fedit-pick' + (p.picking ? ' on' : '')} aria-pressed={p.picking} onClick={() => p.onPick!(p.name)}>{p.picking ? t('ui.editor.pickDone') : t('ui.editor.pick', undefined, 'Pick')}</button> : null}
      </span>
    </label>
  );
}

const endLabel = (e: string): string => t('opt.end.' + e);

/** The body names the other features of the part use (this feature's own is not counted). */
export const otherBodyNames = (doc: PartDoc | null, eff: Wire): Set<string> =>
  usedBodyNames(((doc?.features ?? []) as unknown as Array<Record<string, unknown>>).filter((x) => x.id !== eff.id));

/** Which body an Add or Cut acts on: Automatic (every body the shape reaches) or one of the named bodies of the part. Shown once the part names a body. */
function TargetBody(p: { eff: Wire; change: Change; doc: PartDoc | null }): JSX.Element | null {
  const names = [...otherBodyNames(p.doc, p.eff)];
  const cur = targetBodyOf(p.eff);
  if (cur && !names.includes(cur)) names.push(cur);   // a target the part no longer names stays visible (the kernel reports it)
  if (!names.length) return null;
  return (
    <Select name="target" label={t('opt.target')} value={cur} options={[['', t('opt.target.auto')], ...names.map((n) => [n, n] as [string, string])]} onChange={(v) => p.change(targetPatch(v))} />
  );
}

/** Which bodies a Cut changes: All (every body the shape reaches) or the ticked bodies of the part. Shown once the part names a body. */
function CutFrom(p: { eff: Wire; change: Change; doc: PartDoc | null; label?: string; allLabel?: string }): JSX.Element | null {
  const names = [...otherBodyNames(p.doc, p.eff)];
  const cur = targetBodiesOf(p.eff);
  for (const n of cur) if (!names.includes(n)) names.push(n);   // a body the part no longer names stays visible (the kernel reports it)
  if (!names.length) return null;
  return (
    <div class="fedit-fld" data-path="target" role="group" aria-label={p.label ?? t('opt.cutFrom')}>
      <span class="fedit-fld-label">{p.label ?? t('opt.cutFrom')}</span>
      <Check name="target.all" label={p.allLabel ?? t('opt.cutFrom.all')} value={!cur.length} onChange={(v) => p.change(cutFromPatch(v ? [] : names))} />
      {names.map((n) => <Check key={n} name={'target.' + n} label={n} value={cur.includes(n)} onChange={(v) => p.change(cutFromPatch(v ? [...cur, n] : cur.filter((x) => x !== n)))} />)}
    </div>
  );
}

/** The body control of an Add, Cut or Intersect (not of a New body): Cut from for a cut, Intersect with for an intersect, Target body for an add. */
function BodyTarget(p: { eff: Wire; change: Change; doc: PartDoc | null }): JSX.Element | null {
  const op = opChoiceOf(p.eff.op);
  return op === 'cut' ? <CutFrom {...p} /> : op === 'intersect' ? <CutFrom {...p} label={t('opt.intersectWith')} allLabel={t('opt.intersectWith.all')} /> : op === 'add' ? <TargetBody {...p} /> : null;
}

/** A body reference of a feature in words: its name, or the face that tells which body. */
export function bodyRefText(ref: unknown): string {
  if (typeof ref === 'string') return t('opt.combine.ref.face', { face: ref });
  const r = (ref && typeof ref === 'object' ? ref : {}) as Record<string, unknown>;
  if (typeof r.body === 'string') return r.body;
  if (typeof r.face === 'string') return t('opt.combine.ref.face', { face: r.face });
  if (typeof r.feature === 'string') return t('opt.combine.ref.feature', { id: r.feature });
  if (typeof r.lump === 'number') return t('opt.combine.ref.lump', { n: r.lump + 1 });
  if (typeof r.surface === 'string') return t('opt.combine.ref.surface', { id: r.surface });
  return '';
}

/** A reference field that is only shown (the bodies a feature acts on). `items` are the references behind `text`: with several, each is a chip that lights its body
 *  or face in the view on hover, focus or a tap; one is lit while the pointer or focus is on the field; a broken one is marked and lights nothing. */
function RefText(p: { name: string; label: string; text: string; items?: unknown[] }): JSX.Element {
  const ctx = useContext(RefHoverContext);
  const items = p.items ?? [];
  const broken = (x: unknown): boolean => !!ctx?.broken?.(p.name, x);
  const one = items.length === 1 ? items[0] : undefined;
  const lit = ctx?.hover && one !== undefined ? { onMouseEnter: () => ctx.hover!(p.name, broken(one) ? null : one), onMouseLeave: () => ctx.hover!(p.name, null), onFocusCapture: () => ctx.hover!(p.name, broken(one) ? null : one), onBlurCapture: () => ctx.hover!(p.name, null) } : {};
  return (
    <label class="fedit-fld" data-path={p.name} data-broken={one !== undefined && broken(one) ? 'true' : undefined} {...lit}>
      <span class="fedit-fld-label">{p.label}</span>
      <input type="text" value={p.text} readonly />
      {ctx?.hover && items.length > 1 ? (
        <ChipList
          class="fedit-chip-list fedit-ref-chips" readOnly
          items={items.map((x, i): ChipItem => ({ key: String(i), label: bodyRefText(x), title: bodyRefText(x), kind: 'ref', ...(broken(x) ? { broken: true } : {}) }))}
          removeLabel={() => ''} onRemove={() => {}}
          onHover={(c) => ctx.hover!(p.name, c && !c.broken ? items[Number(c.key)] : null)}
        />
      ) : null}
    </label>
  );
}

/** Combine bodies: how the target and the tool bodies are combined, and whether the tools are kept. Which bodies they are is set where the feature is made (the Bodies panel). */
function CombineOptions(p: { eff: Wire; change: Change }): JSX.Element {
  const { eff, change } = p;
  const op = typeof eff.op === 'string' ? eff.op : 'union';
  const choices = ['union', 'cut', 'intersect', 'split', 'exclude', 'divide'];
  const always = op === 'exclude' || op === 'divide';   // these always use up their tools (keepTools is refused)
  const pieces = Array.isArray(eff.pieces) ? (eff.pieces as unknown[]).map(String) : ['outside', 'inside', 'tool'];
  const tools = Array.isArray(eff.tools) ? eff.tools : [];
  return (
    <Section id="combine" title={t('opt.op')}>
      <Segmented<string> name="op" label={t('opt.op')} value={op} choices={choices} text={(c) => t('opt.op.' + c)} onChange={(v) => change(v === 'exclude' || v === 'divide' ? { op: v, keepTools: null } : { op: v, pieces: null })} />
      <InfoTip testid="info-combine-op" text={t('opt.combine.explain.' + (choices.includes(op) ? op : 'union'), { keep: eff.keepTools === true ? t('opt.combine.explain.kept') : t('opt.combine.explain.used') })} />
      {tools.length === 0 ? <FieldWarn testid="combine-no-tools" text={t('opt.combine.noTools')} /> : null}
      <RefText name="target" label={t('opt.combine.target')} text={bodyRefText(eff.target)} items={eff.target ? [eff.target] : []} />
      <RefText name="tools" label={t('opt.combine.tools')} text={tools.map(bodyRefText).join(', ')} items={tools} />
      {always ? null : <Check name="keepTools" label={t('opt.combine.keepTools')} value={eff.keepTools} onChange={(v) => change({ keepTools: v ? true : null })} />}
      {op === 'divide' ? ['outside', 'inside', 'tool'].map((k) => (
        <Check key={k} name={'pieces.' + k} label={t('opt.combine.piece.' + k)} value={pieces.includes(k)}
          onChange={(v) => { const next = ['outside', 'inside', 'tool'].filter((x) => (x === k ? v : pieces.includes(x))); change({ pieces: next.length === 3 || next.length === 0 ? null : next }); }} />
      )) : null}
    </Section>
  );
}

/** What a moveBody does in words: the translation and the turn; changed by dragging the body (the triball), not typed here. */
export function moveSummary(eff: Wire): string {
  const tr = Array.isArray(eff.translate) ? eff.translate : [];
  const out: string[] = [];
  if (tr.some((x) => Number(x) !== 0)) out.push(t('opt.move.by', { x: fmtNum(tr[0]), y: fmtNum(tr[1]), z: fmtNum(tr[2]) }));
  const r = eff.rotate as { axis?: unknown[]; angle?: unknown } | undefined;
  if (r && typeof r === 'object' && Number(r.angle) !== 0) out.push(t('opt.move.turn', { angle: fmtNum(r.angle), x: fmtNum(r.axis?.[0]), y: fmtNum(r.axis?.[1]), z: fmtNum(r.axis?.[2]) }));
  return out.join('; ') || t('opt.move.none');
}

/** Move or copy bodies: which bodies, how far they went (X, Y and Z, typed here or dragged with the ball), a note of any turn, and whether this makes a copy, and its name. */
function MoveBodyOptions(p: { eff: Wire; change: Change; doc: PartDoc | null }): JSX.Element {
  const { eff, change } = p;
  const bodies = Array.isArray(eff.bodies) ? eff.bodies : eff.bodies !== undefined ? [eff.bodies] : [];
  const copy = eff.copy === true;
  return (
    <Section id="moveBody" title={t('opt.move.title')}>
      <RefText name="bodies" label={t('opt.move.bodies')} text={bodies.map(bodyRefText).join(', ')} items={bodies} />
      {[0, 1, 2].map((i) => {
        const tr = Array.isArray(eff.translate) ? eff.translate : [];
        // numbers and expressions ("=D/2") both stay as typed; the other two axes are kept as they are
        return <Num key={i} name={`translate.${i}`} label={t('opt.move.axis', { axis: ['X', 'Y', 'Z'][i] })} value={tr[i] ?? 0} unit="mm" onChange={(v) => change({ translate: [0, 1, 2].map((k) => (k === i ? v : tr[k] ?? 0)) })} />;
      })}
      {eff.rotate && typeof eff.rotate === 'object' && Number((eff.rotate as { angle?: unknown }).angle) !== 0 ? <RefText name="rotate" label={t('opt.move.turned')} text={moveSummary({ rotate: eff.rotate })} /> : null}
      <Check name="copy" label={t('opt.move.copy')} value={copy} onChange={(v) => change(v ? { copy: true, body: typeof eff.body === 'string' && eff.body ? eff.body : nextBodyName(otherBodyNames(p.doc, eff)) } : { copy: null, body: null })} />
      {copy ? <BodyNameField eff={eff} change={change} /> : null}
    </Section>
  );
}

/** What the kernel's faceRun says about one flat face (the part the Press Pull readout uses). */
export interface FaceRunItem { face?: string; found?: boolean; flat?: boolean; reach?: number; area?: number }

const CONTINUE_LABEL: Record<PressContinue, () => string> = { offset: () => t('opt.pressPull.offset'), straight: () => t('opt.pressPull.straight'), along: () => t('opt.pressPull.along') };
const TAPER_LABEL: Record<TaperType, () => string> = { none: () => t('opt.pressPull.taper.none'), draft: () => t('opt.pressPull.taper.draft'), scale: () => t('opt.pressPull.taper.scale') };

/**
 * Press Pull: Continue Offset (a moveFace, today's behaviour, its own generic fields) or Straight (a pressPull: the flat face continued as if extruded, with
 * a distance and an optional draft or scale taper). Along the walls is listed but cannot be chosen yet. Choosing Offset or Straight converts the feature
 * (moveFace <-> pressPull) and keeps the faces and the distance. A scale taper shows the angle it makes with the walls, from the face's reach (faceRun).
 */
function PressPullOptions(p: { eff: Wire; change: Change; actions?: ThinActions }): JSX.Element {
  const { eff, change } = p;
  const straight = eff.type === 'pressPull';
  const taper = taperTypeOf(eff);
  const faces = Array.isArray(eff.faces) ? eff.faces.filter((f): f is string => typeof f === 'string') : [];
  const [reach, setReach] = useState<number | null | undefined>(undefined);
  const needReach = straight && taper === 'scale' && faces.length > 0 && !!p.actions?.faceRun;
  const key = faces.join(',') + '|' + String(eff.id ?? '');
  useEffect(() => {
    if (!needReach) { setReach(undefined); return; }
    let live = true;
    p.actions!.faceRun!(faces, typeof eff.id === 'string' ? eff.id : undefined)
      .then((items) => { if (live) { const rs = (items ?? []).filter((i) => i.found !== false && i.flat !== false && typeof i.reach === 'number').map((i) => i.reach as number); setReach(rs.length ? Math.max(...rs) : null); } })
      .catch(() => { if (live) setReach(null); });
    return () => { live = false; };
  }, [needReach, key]);
  const deg = needReach && typeof reach === 'number' ? scaleTaperAngle(reach, taperScaleOf(eff), eff.distance) : null;
  return (
    <Section id="pressPull" title={t('opt.pressPull.title')}>
      {pressHasContinue(eff) ? (
        <label class="fedit-fld" data-path="continue">
          <span class="fedit-fld-label">{t('opt.pressPull.continue')}</span>
          <select value={pressContinueOf(eff)} onChange={(e) => { const patch = patchContinue(eff, (e.currentTarget as HTMLSelectElement).value as PressContinue); if (patch) change(patch); }}>
            {PRESS_CONTINUES.map((c) => <option key={c} value={c} disabled={!pressContinueEnabled(c)}>{CONTINUE_LABEL[c]()}</option>)}
          </select>
        </label>
      ) : null}
      {straight ? <>
        <Num name="distance" label={t('opt.pressPull.distance')} value={eff.distance} unit="mm" onChange={(v) => change({ distance: v })} />
        <Select name="taper" label={t('opt.pressPull.taper')} value={taper} options={TAPER_TYPES.map((x) => [x, TAPER_LABEL[x]()] as [string, string])} onChange={(v) => change(patchTaperType(eff, v as TaperType))} />
        {taper === 'draft' ? <Num name="taper.angle" label={t('opt.pressPull.angle')} value={taperAngleOf(eff)} unit="°" plain onChange={(v) => change(patchTaperAngle(v))} /> : null}
        {taper === 'scale' ? <Num name="taper.endScale" label={t('opt.pressPull.endScale')} value={taperScaleOf(eff)} unit="×" plain onChange={(v) => change(patchTaperScale(v))} /> : null}
        {taper === 'scale' && needReach && reach !== undefined && deg !== null ? <RefText name="taper.readout" label={t('opt.pressPull.readout')} text={`${Math.round(deg * 100) / 100}°`} /> : null}
      </> : null}
    </Section>
  );
}

/** Scale bodies: one factor for every direction, or one per axis (the kernel stretches along cylinder and cone axes and refuses what it cannot keep exact), and the point it grows from. */
function ScaleOptions(p: { eff: Wire; change: Change }): JSX.Element {
  const { eff, change } = p;
  const raw = eff.factor ?? eff.factors;
  const per = Array.isArray(raw) && raw.length === 3 ? raw : null;
  const uniform = !per || per.every((v) => v === per[0]);
  const one = per ? per[0] : raw ?? 1;
  const at = Array.isArray(eff.at) ? eff.at : Array.isArray(eff.origin) ? eff.origin : null;
  const about = at ? 'point' : eff.about === 'origin' ? 'origin' : 'centroid';
  const bodies = Array.isArray(eff.bodies) ? eff.bodies : eff.bodies !== undefined ? [eff.bodies] : [];
  const axis = (i: number, v: number | string) => change({ factor: [0, 1, 2].map((k) => (k === i ? v : per?.[k] ?? one)), factors: null });
  return (
    <Section id="scale" title={t('opt.scale.title')}>
      <Check name="uniform" label={t('opt.scale.uniform')} value={uniform} onChange={(v) => change({ factor: v ? one : [one, one, one], factors: null })} />
      {uniform
        ? <Num name="factor" label={t('opt.scale.factor')} value={one} unit="" plain onChange={(v) => change({ factor: v, factors: null })} />
        : [t('opt.scale.x'), t('opt.scale.y'), t('opt.scale.z')].map((label, i) => <Num key={i} name={`factor.${i}`} label={label} value={per?.[i] ?? one} unit="" plain onChange={(v) => axis(i, v)} />)}
      <Select name="about" label={t('opt.scale.about')} value={about} options={[['centroid', t('opt.scale.about.centroid')], ['origin', t('opt.scale.about.origin')], ...(at ? [['point', t('opt.scale.about.point')] as [string, string]] : [])]}
        onChange={(v) => change({ about: v === 'origin' ? 'origin' : null, at: v === 'point' ? at : null, origin: null })} />
      {at ? <RefText name="at" label={t('opt.scale.point')} text={at.map((x) => fmtNum(x)).join(', ')} /> : null}
      <RefText name="bodies" label={t('opt.scale.bodies')} text={bodies.length ? bodies.map(bodyRefText).join(', ') : t('opt.scale.all')} items={bodies} />
    </Section>
  );
}

/** The two body names of a split or lip joint: [below, above]. */
function NamesFields(p: { eff: Wire; change: Change }): JSX.Element {
  const [below, above] = Array.isArray(p.eff.names) ? (p.eff.names as unknown[]).map(String) : ['', ''];
  const set = (i: 0 | 1, v: string) => p.change({ names: newNames(p.eff.names, i, v) });
  return (
    <>
      <label class="fedit-fld" data-path="names.0">
        <span class="fedit-fld-label">{t('opt.split.below')}</span>
        <input {...textAttrs} type="text" value={below ?? ''} onChange={(e) => set(0, (e.currentTarget as HTMLInputElement).value)} />
      </label>
      <label class="fedit-fld" data-path="names.1">
        <span class="fedit-fld-label">{t('opt.split.above')}</span>
        <input {...textAttrs} type="text" value={above ?? ''} onChange={(e) => set(1, (e.currentTarget as HTMLInputElement).value)} />
      </label>
    </>
  );
}

/** Where the plane is: one of the standard planes or a reference plane here (a picked face is set with Pick in the Plane section), its offset along the normal and its direction; and which body is cut. */
function PlaneFields(p: { eff: Wire; change: Change; doc: PartDoc | null }): JSX.Element {
  const { eff, change } = p;
  const bodies = targetChoices(p.doc, String(eff.id ?? ''), eff.target);
  return (
    <>
      <Select name="planeChoice" label={t('opt.split.plane')} value={planeValue(eff.plane)} options={planeChoices(p.doc, String(eff.id ?? ''), eff.plane)} onChange={(v) => change({ plane: planeRef(v) })} />
      <Num name="offset" label={t('opt.split.offset')} value={eff.offset ?? 0} unit="mm" onChange={(v) => change({ offset: v === 0 || v === '' ? null : v })} />
      <Check name="flip" label={t('opt.split.flip')} value={eff.flip} onChange={(v) => change({ flip: v ? true : null })} />
      {bodies.length > 1 ? <Select name="target" label={t('opt.split.target')} value={bodies.find(([v]) => v === targetName(eff.target))?.[0] ?? ''} options={bodies} onChange={(v) => change({ target: v ? { body: v } : null })} /> : null}
    </>
  );
}
const targetName = (t: unknown): string => (typeof t === 'string' ? t : typeof (t as { body?: unknown } | null)?.body === 'string' ? String((t as { body: string }).body) : '');

/** Split a body by a plane: the plane, the names of the halves and which half to keep. */
function SplitOptions(p: { eff: Wire; change: Change; doc: PartDoc | null }): JSX.Element {
  const { eff, change } = p;
  return (
    <Section id="split" title={t('opt.split.title')}>
      <PlaneFields {...p} />
      <NamesFields eff={eff} change={change} />
      <Select name="keep" label={t('opt.split.keep')} value={eff.keep === 'below' || eff.keep === 'above' ? String(eff.keep) : 'both'} options={[['both', t('opt.split.keep.both')], ['below', t('opt.split.keep.below')], ['above', t('opt.split.keep.above')]]} onChange={(v) => change({ keep: v === 'both' ? null : v })} />
    </Section>
  );
}

/** A split with a tongue and a groove: where, how high and wide the tongue is, how far in from the outer wall, the clearance of the groove and which half carries the tongue. */
function LipJointOptions(p: { eff: Wire; change: Change; doc: PartDoc | null }): JSX.Element {
  const { eff, change } = p;
  const ratio = eff.width === undefined || eff.width === null || eff.width === '';
  const centred = eff.inset === undefined || eff.inset === null || eff.inset === '';
  return (
    <Section id="lipJoint" title={t('opt.lipJoint.title')}>
      <PlaneFields {...p} />
      <NamesFields eff={eff} change={change} />
      <Select name="tongue" label={t('opt.lipJoint.tongue')} value={eff.tongue === 'above' ? 'above' : 'below'} options={[['below', t('opt.lipJoint.tongue.below')], ['above', t('opt.lipJoint.tongue.above')]]} onChange={(v) => change({ tongue: v === 'above' ? 'above' : null })} />
      <Num name="height" label={t('opt.lipJoint.height')} value={eff.height} unit="mm" onChange={(v) => change({ height: v })} />
      <Select name="widthMode" label={t('opt.lipJoint.widthMode')} value={ratio ? 'ratio' : 'mm'} options={[['ratio', t('opt.lipJoint.widthMode.ratio')], ['mm', t('opt.lipJoint.widthMode.mm')]]}
        onChange={(v) => change(v === 'ratio' ? { width: null, widthRatio: 0.5 } : { width: 1, widthRatio: null })} />
      {ratio
        ? <Num name="widthRatio" label={t('opt.lipJoint.widthRatio')} value={eff.widthRatio ?? 0.5} unit="" plain onChange={(v) => change({ widthRatio: v })} />
        : <Num name="width" label={t('opt.lipJoint.width')} value={eff.width} unit="mm" onChange={(v) => change({ width: v })} />}
      <Check name="centred" label={t('opt.lipJoint.centred')} value={centred} onChange={(v) => change({ inset: v ? null : 0.5 })} />
      {centred ? null : <Num name="inset" label={t('opt.lipJoint.inset')} value={eff.inset} unit="mm" onChange={(v) => change({ inset: v })} />}
      <Num name="clearance" label={t('opt.lipJoint.clearance')} value={eff.clearance ?? 0.2} unit="mm" onChange={(v) => change({ clearance: v })} />
    </Section>
  );
}

/** A ball: how big it is, where its centre is, and whether it is a body of its own, joins the part or cuts it. */
function SphereOptions(p: { eff: Wire; change: Change; doc: PartDoc | null }): JSX.Element {
  return (
    <Section id="sphere" title={t('opt.sphere.title')}>
      <Num name="radius" label={t('opt.sphere.radius')} value={p.eff.radius} unit="mm" onChange={(v) => p.change({ radius: v })} />
      <SolidPlacement {...p} />
    </Section>
  );
}

/** Cell Grid: the cell (shape, size), the wall between cells, how many (a count or a filled area), the border, the turn and the depth; a live count from the kernel's marker. */
function CellGridOptions(p: { eff: Wire; change: Change; actions?: ThinActions }): JSX.Element {
  const { eff, change } = p;
  const two = hasTwoSizes(eff.shape);
  const [w, h] = cellSizeOf(eff);
  const spacing = spacingOf(eff);
  const fill = fillOf(eff);
  const area = areaOf(eff);
  const [building, setBuilding] = useState(previewChecking.peek());
  useEffect(() => previewChecking.subscribe(setBuilding), []);
  const [refused, setRefused] = useState(previewRefused.peek());
  const [refusal, setRefusal] = useState(previewRefusal.peek());
  useEffect(() => previewRefusal.subscribe(setRefusal), []);
  const [waited, setWaited] = useState(0);   // seconds a preview has been running: a long one says so
  useEffect(() => { if (!building) { setWaited(0); return; } const t0 = Date.now(); const id = setInterval(() => setWaited(Math.floor((Date.now() - t0) / 1000)), 1000); return () => clearInterval(id); }, [building]);
  useEffect(() => previewRefused.subscribe(setRefused), []);   // after a refusal the count is of an older draft: say there is none   // a big grid takes seconds: say so instead of showing the last count as if it were current
  const m = cellMarkerOf(p.actions?.marker?.(String(eff.id ?? '')));
  const round = !!m && m.surface !== '' && m.surface !== 'plane';
  const fitting = isFit(eff) && !round;
  const fitNow = fitting ? fitPatch(eff) : null;
  // in Fit mode every change also works out the size and the wall again
  const changeFit = (patch: Wire): void => { const f = fitPatch({ ...eff, ...patch }); change('patch' in f ? { ...patch, ...f.patch } : patch); };
  const fitIn = fitInputs(eff);
  const canFit = !round && eff.shape === 'hex';
  const cellProblem = fill === 'count' ? countProblem(eff) : null;   // the cause the kernel's refusal would give, said at the field the user typed
  const pitch = Array.isArray(eff.pitch) ? eff.pitch : [];
  return (
    <Section id="cellGrid" title={t('opt.cellGrid.title')}>
      <Select name="shape" label={t('opt.cellGrid.shape')} value={String(eff.shape ?? 'hex')} options={CELL_SHAPES.map((k): [string, string] => [k, t('opt.cellGrid.shape.' + k)])} onChange={(v) => change(cellShapePatch(eff, v as CellShape))} />
      {fitting ? null : <Num name="size" label={t(two ? 'opt.cellGrid.width' : 'opt.cellGrid.size')} value={w} unit="mm" onChange={(v) => change(cellSizePatch(eff, 0, v))} />}
      {two && !fitting ? <Num name="size.1" label={t('opt.cellGrid.height')} value={h} unit="mm" onChange={(v) => change(cellSizePatch(eff, 1, v))} /> : null}
      {fitting ? null : <>
      <Select name="spacing" label={t('opt.cellGrid.spacing')} value={spacing} options={[['web', t('opt.cellGrid.spacing.web')], ['pitch', t('opt.cellGrid.spacing.pitch')]]} onChange={(v) => change(spacingPatch(eff, v as 'web' | 'pitch', [w, h]))} />
      {spacing === 'web'
        ? <Num name="web" label={t('opt.cellGrid.web')} value={eff.web} unit="mm" onChange={(v) => change({ web: v })} />
        : [0, 1].map((i) => <Num key={i} name={`pitch.${i}`} label={t(i === 0 ? 'opt.cellGrid.pitchX' : 'opt.cellGrid.pitchY')} value={pitch[i] ?? ''} unit="mm" onChange={(v) => change({ pitch: [0, 1].map((k) => (k === i ? v : pitch[k] ?? v)) })} />)}
      </>}
      <Check name="stagger" label={t('opt.cellGrid.stagger')} value={eff.stagger} onChange={(v) => (fitting ? changeFit({ stagger: v }) : change({ stagger: v }))} />
      <Select name="fill" label={t('opt.cellGrid.fill')} value={fitting ? 'fit' : fill} options={[['count', t('opt.cellGrid.fill.count')], ['area', t('opt.cellGrid.fill.area')], ...(canFit ? [['fit', t('opt.cellGrid.fill.fit')] as [string, string]] : [])]} onChange={(v) => change(v === 'fit' ? enterFitPatch(eff) : fillPatch(v as 'count' | 'area', w || 4))} />
      {fitting ? (
        <>
          <Num name="area.width" label={t('opt.cellGrid.areaWidth')} value={area.width ?? ''} unit="mm" onChange={(v) => changeFit(areaPatch(eff, 'width', v))} />
          <Num name="area.height" label={t('opt.cellGrid.areaHeight')} value={area.height} unit="mm" onChange={(v) => changeFit(areaPatch(eff, 'height', v))} />
          <Num name="margin" label={t('opt.cellGrid.fit.rim')} value={eff.margin} unit="mm" onChange={(v) => changeFit({ margin: v })} />
          <Num name="columns" label={t('opt.cellGrid.columns')} value={eff.columns} unit="" plain onChange={(v) => changeFit({ columns: v })} />
          <Num name="rows" label={t('opt.cellGrid.rows')} value={eff.rows} unit="" plain onChange={(v) => changeFit({ rows: v })} />
          {fitNow && 'fit' in fitNow
            ? <Readout testid="cell-grid-fit" tip={<InfoTip text={t('opt.cellGrid.fit.fixed')} />} rows={[
              [t('opt.cellGrid.ro.size'), t('opt.cellGrid.ro.mm', { v: +fitNow.fit.size.toFixed(2) })],
              [t('opt.cellGrid.ro.web'), t('opt.cellGrid.ro.mm', { v: +fitNow.fit.web.toFixed(2) })],
              [t('opt.cellGrid.ro.borderSides'), t('opt.cellGrid.ro.mm', { v: +fitNow.fit.rimX.toFixed(2) })],
              [t('opt.cellGrid.ro.borderEnds'), t('opt.cellGrid.ro.mm', { v: +fitNow.fit.rimY.toFixed(2) })]]} />
            : <FieldWarn testid="cell-grid-fit" text={t('opt.cellGrid.fit.problem.' + (fitNow && 'problem' in fitNow ? fitNow.problem : 'noFit'))} />}
          {fitNow && 'fit' in fitNow && fitNow.fit.size > 0 && fitNow.fit.web > fitNow.fit.size ? <FieldWarn testid="cell-grid-fit-fat" text={t('opt.cellGrid.fit.fat')} /> : null}
          <div class="fedit-note" data-testid="cell-grid-fit-suggest">
            {t('opt.cellGrid.fit.try')}{' '}
            {suggestFit(fitIn.width, fitIn.height, fitIn.rim, fitIn.stagger, fitNow && 'fit' in fitNow ? fitNow.fit.size : w || 6).map((x) => (
              <button key={`${x.columns}x${x.rows}`} type="button" class="fedit-pair" onClick={() => changeFit({ columns: x.columns, rows: x.rows })}>{t('opt.cellGrid.fit.pair', { columns: x.columns, rows: x.rows, size: +x.size.toFixed(2) })}</button>
            ))}
          </div>
        </>
      ) : fill === 'count' ? (
        <>
          <Num name="rows" label={t('opt.cellGrid.rows')} value={eff.rows} unit="" plain onChange={(v) => change({ rows: v })} />
          <Num name="columns" label={t('opt.cellGrid.columns')} value={eff.columns} unit="" plain onChange={(v) => change({ columns: v })} />
        </>
      ) : (
        <>
          <Num name="area.width" label={t('opt.cellGrid.areaWidth')} value={area.width ?? ''} unit="mm" allowEmpty onChange={(v) => change(areaPatch(eff, 'width', v))} />
          <Num name="area.height" label={t('opt.cellGrid.areaHeight')} value={area.height} unit="mm" onChange={(v) => change(areaPatch(eff, 'height', v))} />
          <Num name="area.offset.0" label={t('opt.cellGrid.offsetX')} value={area.offset[0]} unit="mm" onChange={(v) => change(areaPatch(eff, 'dx', v))} />
          <Num name="area.offset.1" label={t('opt.cellGrid.offsetY')} value={area.offset[1]} unit="mm" onChange={(v) => change(areaPatch(eff, 'dy', v))} />
          <InfoTip text={t('opt.cellGrid.areaNote')} testid="info-area" />
        </>
      )}
      {round || fitting ? null : <Check name="keepPartial" label={t('opt.cellGrid.keepPartial')} value={eff.keepPartial === true} onChange={(v) => change({ keepPartial: v })} />}
      {fitting ? null : <Num name="margin" label={t('opt.cellGrid.margin')} value={eff.margin} unit="mm" onChange={(v) => change({ margin: v })} />}
      <Num name="angle" label={t('opt.cellGrid.angle')} value={eff.angle ?? 0} unit="deg" onChange={(v) => change({ angle: v })} />
      <Select name="depthMode" label={t('opt.cellGrid.depth')} value={cellThrough(eff) ? 'through' : 'blind'} options={[['through', t('opt.cellGrid.depth.through')], ['blind', t('opt.cellGrid.depth.blind')]]} onChange={(v) => change({ depth: v === 'through' ? 'through' : (cellThrough(eff) ? 1 : eff.depth) })} />
      {cellThrough(eff) ? null : <Num name="depth" label={t('opt.cellGrid.blindDepth')} value={eff.depth} unit="mm" onChange={(v) => change({ depth: v })} />}
      {building
        ? <Readout testid="cell-grid-count" rows={[[t('opt.cellGrid.ro.cells'), waited >= 3 ? t('opt.cellGrid.buildingLong', { s: waited }) : t('opt.cellGrid.building')]]} />
        : refused
          ? <FieldWarn testid="cell-grid-count" text={cellProblem ? t(cellProblem.kind === 'none' ? 'opt.cellGrid.noCount' : 'opt.cellGrid.tooMany', { cells: cellProblem.kind === 'tooMany' ? cellProblem.cells : 0, max: MAX_CELLS }) : refusal ? refusal : t('opt.cellGrid.refused')} />
          : <Readout testid="cell-grid-count" rows={[[t('opt.cellGrid.ro.cells'), m ? t('opt.cellGrid.count', { cells: m.cells, columns: m.columns, rows: m.rows }) : t('opt.cellGrid.countWait')]]}
              tip={<InfoTip text={t(round ? 'opt.cellGrid.noteRound' : eff.keepPartial === true ? 'opt.cellGrid.notePartial' : 'opt.cellGrid.noteWhole')} testid="info-cells" />} />}
      {!building && !refused && m && openPercent(eff, m) !== null ? <Readout testid="cell-grid-open" rows={[[t('opt.cellGrid.ro.open'), t('opt.cellGrid.open', { pct: +(openPercent(eff, m) ?? 0).toFixed(1) })]]} tip={<InfoTip text={t('opt.cellGrid.openNote')} testid="info-open" />} /> : null}
      {!building && !refused && m && buildSeconds(m.cells) !== null ? <Readout testid="cell-grid-time" rows={[[t('opt.cellGrid.ro.time'), t('opt.cellGrid.time', { s: buildSeconds(m.cells) ?? 0 })]]} /> : null}
      {!building && !refused && m && eff.keepPartial === true && (m.partialCells || m.droppedSlivers) ? <Readout testid="cell-grid-trimmed" rows={[[t('opt.cellGrid.ro.trimmed'), t('opt.cellGrid.trimmed', { count: m.partialCells ?? 0, slivers: m.droppedSlivers ?? 0 })]]} /> : null}
    </Section>
  );
}

/** Delete or keep bodies: which bodies (the mode is the generic field). */
function DeleteBodyOptions(p: { eff: Wire }): JSX.Element {
  const bodies = Array.isArray(p.eff.bodies) ? p.eff.bodies : [];
  return (
    <Section id="deleteBody" title={t('opt.move.bodies')}>
      <RefText name="bodies" label={t('opt.move.bodies')} text={bodies.map(bodyRefText).join(', ')} items={bodies} />
    </Section>
  );
}

/** The name a new body gets in the document: the Bodies panel lists it, and later features refer to it. */
export function BodyNameField(p: { eff: Wire; change: Change }): JSX.Element {
  return (
    <label class="fedit-fld" data-path="body">
      <span class="fedit-fld-label">{t('opt.bodyName')}</span>
      <input {...textAttrs} type="text" value={typeof p.eff.body === 'string' ? p.eff.body : ''} onChange={(e) => p.change({ body: (e.currentTarget as HTMLInputElement).value.trim() || null })} />
    </label>
  );
}

/** The Axis of a revolve as a list of the sketch's straight lines, named in words ('Sketch vertical axis'), or null when the sketch is not known (the generic id field stays). */
export function revolveAxisField(doc: PartDoc | null, eff: Wire): { value: string; options: Array<[string, string]> } | null {
  const sk = (doc?.features ?? []).find((f) => f.id === eff.sketch && f.type === 'sketch') as { id: string; type: string } | undefined;
  if (!sk) return null;
  const options = axisChoices(sk, { addAxes: true });
  const cur = typeof eff.axis === 'string' ? eff.axis : '';
  if (cur && !options.some(([id]) => id === cur)) options.unshift([cur, cur]);
  if (!cur) options.unshift(['', t('opt.axis.none')]);
  return { value: cur, options };
}

function ExtrudeOptions(p: { eff: Wire; change: Change; pickingPath?: string | null; onPick?(path: string): void; revolve: boolean; doc: PartDoc | null; actions?: ThinActions }): JSX.Element {
  const { eff, change } = p;
  const ends = endsFor(p.revolve ? 'revolve' : 'extrude');
  const raw = endOf(eff);
  const end: EndCondition = raw;
  const options: Array<[string, string]> = ends.map((e) => [e, endLabel(e)]);
  if (!ends.includes(raw)) options.unshift([raw, endLabel(raw)]);   // an end the editor does not offer stays visible (the kernel reports it)
  const draftAngle = typeof eff.draft === 'number' ? eff.draft : 0;
  const axisOf = p.revolve ? revolveAxisField(p.doc, eff) : null;
  const miss = cutMissOffers(eff, p.revolve ? null : p.actions?.cutSide ?? null);
  const sketchFeat = !p.revolve && typeof eff.sketch === 'string' ? ((p.doc?.features ?? []) as unknown as Array<{ id?: string; points?: Array<{ id: string }> }>).find((f) => f.id === eff.sketch) : undefined;
  const sketchPoint = sketchFeat?.points?.[0]?.id ?? null;   // direction 2 starts at a point of the sketch itself: its plane is the sketch plane
  const twoDir = !p.revolve && dir2Of(eff) > 0;
  // the rarely used options fold away while they are all neutral (a through-all end keeps them open: its Both directions box is a common choice); what is set shows as a one-line summary, and a feature that uses one opens it
  const optionsSet = [
    eff.flip ? t('opt.flip') : '',
    !p.revolve && draftAngle !== 0 ? `${t('opt.draft')} ${fmtNum(draftAngle)}°` : '',
    !p.revolve && endScaleOf(eff) !== 1 ? `${t('opt.endScale')} ×${fmtNum(endScaleOf(eff))}` : '',
    !p.revolve && twistOf(eff) !== 0 ? `${t('opt.twist')} ${fmtNum(twistOf(eff))}°` : '',
  ].filter(Boolean).join(' · ');
  return (
    <>
      <Section id="end" title={t('opt.section.end')}>
        <Select name="end" label={t('opt.end')} value={end} options={options} onChange={(v) => change(patchEnd(eff, v as EndCondition))} />
        {!p.revolve && endNeedsDepth(end) ? (twoDir
          ? <Num name="depth" plain label={t('opt.dir1')} value={dir1Of(eff) ?? 0} unit="mm" onChange={(v) => { if (typeof v === 'number') change(patchDirs(eff, v, dir2Of(eff), sketchPoint!)); }} />
          : <Num name="depth" label={end === 'mid' ? t('opt.depth.total') : t('opt.depth')} value={eff.depth} unit="mm" onChange={(v) => change({ depth: v })} />) : null}
        {!p.revolve && dir2Offered(eff, end, sketchPoint) ? <Num name="depth2" plain label={t('opt.dir2')} value={dir2Of(eff)} unit="mm" onChange={(v) => { if (typeof v === 'number') change(patchDirs(eff, dir1Of(eff) ?? 0, Math.max(v, 0), sketchPoint!)); }} /> : null}
        {p.revolve ? <Num name="angle" label={end === 'mid' ? t('opt.angle.total') : t('opt.angle')} value={eff.angle ?? 360} unit="°" onChange={(v) => change({ angle: v })} /> : null}
        {!p.revolve && endNeedsObject(end) ? <>
          <ObjectRefField name="endRef" label={t('opt.endRef')} value={eff.endRef} doc={p.doc} selfId={String(eff.id ?? '')} bodies picking={p.pickingPath === 'endRef'} onPick={p.onPick} onChange={(r) => change({ endRef: r })} />
          <Num name="endOffset" label={t('opt.endOffset')} value={eff.endOffset ?? 0} unit="mm" onChange={(v) => change({ endOffset: v })} />
        </> : null}
        {!p.revolve && startAllowed(end) && !twoDir ? <>
          <Select name="start" label={t('opt.start')} value={startOf(eff)} options={[['sketch', t('opt.start.sketch')], ['fromObject', t('opt.start.fromObject')]]} onChange={(v) => change(patchStart(v as StartCondition))} />
          {startOf(eff) === 'fromObject' ? <>
            <ObjectRefField name="startRef" label={t('opt.startRef')} value={eff.startRef} doc={p.doc} selfId={String(eff.id ?? '')} bodies={false} picking={p.pickingPath === 'startRef'} onPick={p.onPick} onChange={(r) => change({ startRef: r })} />
            <Num name="startOffset" label={t('opt.startOffset')} value={eff.startOffset ?? 0} unit="mm" onChange={(v) => change({ startOffset: v })} />
          </> : null}
        </> : null}
      </Section>
      {axisOf ? <Section id="axis" title={t('opt.axis')}>
        <Select name="axis" label={t('opt.axis')} value={axisOf.value} options={axisOf.options} onChange={(v) => {
          // a sketch axis with no line on it: the construction line is added to the sketch first, then it becomes the axis
          if (v === SKETCH_X || v === SKETCH_Y) { if (typeof eff.sketch === 'string') void p.actions?.addSketchAxis?.(eff.sketch, v).then((id) => { if (id) change({ axis: id }); }); return; }
          change({ axis: v });
        }} />
      </Section> : null}
      <Section id="op" title={t('opt.op')}>
        <Segmented<string> name="op" label={t('opt.op')} value={opChoiceOf(eff.op)} choices={opChoices()} text={(c) => t('opt.op.' + c)} onChange={(v) => change(opPatch(v as 'new' | 'add' | 'cut', eff, otherBodyNames(p.doc, eff)))} />
        {opChoiceOf(eff.op) === 'new' ? <BodyNameField eff={eff} change={change} /> : null}
        <BodyTarget eff={eff} change={change} doc={p.doc} />
        {p.actions?.cutProblem && eff.op === 'cut' ? (
          <div class="fedit-note fedit-warn" role="alert" data-note={'cut-' + p.actions.cutProblem}>
            {t(p.actions.cutProblem === 'nothing' ? 'opt.cut.nothing' : 'opt.cut.miss')}
            {p.actions.cutProblem === 'miss' && miss.flip ? <button type="button" data-act="flip-cut" onClick={() => change({ flip: eff.flip === true ? null : true })}>{t('opt.flip')}</button> : null}
            {p.actions.cutProblem === 'miss' && miss.both ? <button type="button" data-act="both-ways" onClick={() => change(patchBothWays(eff, true))}>{t('opt.bothWays')}</button> : null}
            <button type="button" data-act="switch-add" onClick={() => change({ op: 'add', flip: null })}>{t('opt.cut.switchAdd')}</button>
          </div>
        ) : null}
      </Section>
      <Section id="options" title={t('opt.section.options')} summary={optionsSet} defaultClosed={optionsSet === '' && (p.revolve || !endHasBothWays(end))}>
        {!p.revolve && endHasBothWays(end) ? <Check name="bothWays" label={t('opt.bothWays')} value={bothWaysOf(eff)} onChange={(v) => change(patchBothWays(eff, v))} /> : null}
        {end !== 'mid' && end !== 'throughBoth' ? <Check name="flip" label={t('opt.flip')} value={eff.flip} onChange={(v) => change({ flip: v ? true : null })} /> : null}
        {!p.revolve && endAllowsDraft(end) && twistOf(eff) === 0 && endScaleOf(eff) === 1 ? <>
          <Num name="draft" label={t('opt.draft')} value={draftAngle} unit="°" plain onChange={(v) => change(patchDraft(eff, Number(v)))} />
          {draftAngle > 0 ? <Check name="draftOut" label={t('opt.draftOut')} value={eff.draftOut} onChange={(v) => change({ draftOut: v ? true : null })} /> : null}
        </> : null}
        {!p.revolve && endAllowsEndScale(end) && draftAngle === 0 && twistOf(eff) === 0 ? (
          <Num name="endScale" label={t('opt.endScale')} value={endScaleOf(eff)} unit="×" plain onChange={(v) => change(patchEndScale(v))} />
        ) : null}
        {!p.revolve && endAllowsTwist(end) && draftAngle === 0 && endScaleOf(eff) === 1 ? <>
          <Num name="twist" label={t('opt.twist')} value={twistOf(eff)} unit="°" onChange={(v) => change(patchTwist(eff, v))} />
          {twistOf(eff) !== 0 ? <>
            <Num name="twistCentreX" label={t('opt.twistCentreX')} value={twistCentreOf(eff)[0]} unit="mm" plain onChange={(v) => change(patchTwistCentre(eff, 0, Number(v)))} />
            <Num name="twistCentreY" label={t('opt.twistCentreY')} value={twistCentreOf(eff)[1]} unit="mm" plain onChange={(v) => change(patchTwistCentre(eff, 1, Number(v)))} />
          </> : null}
        </> : null}
      </Section>
      <ThinSection eff={eff} change={change} doc={p.doc} actions={p.actions} />
    </>
  );
}


// ---- thin wall (Extrude, Extruded cut, Revolve) ----

/** What the open-profile hint card can do beyond changing the feature's own fields; the app implements them (each is ONE undo step). */
export interface ThinActions {
  thickenSurfaces?(id: string): string[];   // the surfaces of the Thickens edited together
  thickenLimit?(id: string, draft: Wire): Promise<ThickenLimit | null>;   // the largest wall that builds (null: no limit)
  /** Add the closing line to the sketch. */
  closeWithLine(sketchId: string): void;
  /** Join near loose ends and drop duplicate lines in the sketch. */
  joinGaps(sketchId: string): void;
  /** Turn the extrude into a surface extrude. */
  asSurface(): void;
  /** Revolve: add a construction line along the sketch's horizontal (`@sketchX`) or vertical (`@sketchY`) axis; its id, or null. */
  addSketchAxis?(sketchId: string, which: string): Promise<string | null>;
  /** The cut in the editor removed nothing: no body under the sketch (`nothing`) or a body it does not reach (`miss`). */
  cutProblem?: 'nothing' | 'miss' | null;
  /** For a cut that misses: where the body lies from it (see cutBodySide), so the note offers Flip direction only when it may help. */
  cutSide?: CutBodySide;
  /** Fillet / chamfer: the feature's edge list with the edges that continue it tangentially, read on the body it is applied to (null: nothing to add). */
  chainEdges?(eff: Wire): Promise<unknown[] | null>;
  /** Press Pull: the kernel's faceRun of flat faces as they are before the feature `beforeId` (reach and area of each), for the scale taper's angle readout. */
  faceRun?(faces: string[], beforeId?: string): Promise<FaceRunItem[] | null>;
  /** The faces selected in the view right now (the Shell's own-wall list takes them). */
  selectedFaces?(): string[];
  /** Fillet: which profiles and options the kernel takes for the picked edges (each refused one with a plain reason). */
  blendOptions?(kind: 'fillet' | 'chamfer', picks: unknown[], beforeId?: string): Promise<BlendOptionsReply | null>;
  /** Blend surface: the sides (+1 / -1 against each face's outward normal) the kernel chose for the feature as it is built now, for the Flip buttons and the side text (null: not built). */
  blendSides?(id: string): number[] | null;
  /** The marker the kernel returned for a feature on screen now (Cell Grid's live cell count), or null. */
  marker?(id: string): Record<string, unknown> | null;
  /** Blend surface: the default two-point span of the two faces (blendSpanFromFaces on the meshes on screen; null when it cannot be told). */
  blendSpan?(faces: string[]): BlendSpan | null; view?: TagView;
}

const ARCH = 'M3 14 Q12 0 21 14';
const SIDE_ICON: Record<ThinSide, JSX.Element> = {
  // an arch (the profile curve) with a band on the chosen side: inside = below, outside = above, both = either side, mid = centred
  inside: <svg viewBox="0 0 24 16" width="24" height="16" aria-hidden="true"><path d={ARCH} fill="none" stroke="currentColor" stroke-opacity=".35" stroke-width="4" transform="translate(0 2.5)" /><path d={ARCH} fill="none" stroke="currentColor" stroke-width="1.2" /></svg>,
  outside: <svg viewBox="0 0 24 16" width="24" height="16" aria-hidden="true"><path d={ARCH} fill="none" stroke="currentColor" stroke-opacity=".35" stroke-width="4" transform="translate(0 -2.5)" /><path d={ARCH} fill="none" stroke="currentColor" stroke-width="1.2" /></svg>,
  both: <svg viewBox="0 0 24 16" width="24" height="16" aria-hidden="true"><path d={ARCH} fill="none" stroke="currentColor" stroke-opacity=".35" stroke-width="7" /><path d={ARCH} fill="none" stroke="currentColor" stroke-width="1.2" /></svg>,
  mid: <svg viewBox="0 0 24 16" width="24" height="16" aria-hidden="true"><path d={ARCH} fill="none" stroke="currentColor" stroke-opacity=".35" stroke-width="4" /><path d={ARCH} fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2 2" /></svg>,
};

/** A segmented control: one button per choice, the chosen one pressed. */
function Segmented<T extends string>(p: { name: string; label: string; value: T; choices: T[]; text(c: T): string; icon?(c: T): JSX.Element; onChange(v: T): void }): JSX.Element {
  return (
    <div class="fedit-fld seg" data-path={p.name} role="radiogroup" aria-label={p.label}>
      <span class="fedit-fld-label">{p.label}</span>
      <span class="fedit-seg">
        {p.choices.map((c) => (
          <button key={c} type="button" role="radio" aria-checked={p.value === c} class={'fedit-seg-btn' + (p.value === c ? ' on' : '')} data-value={c} title={p.text(c)} onClick={() => p.onChange(c)}>
            {p.icon ? p.icon(c) : null}<span class="fedit-seg-text">{p.text(c)}</span>
          </button>
        ))}
      </span>
    </div>
  );
}

/** The sketch of the feature holds an open chain (a thin wall can be made of it, with its end caps). */
const hasOpenChain = (doc: PartDoc | null, sketchId: unknown): boolean => {
  const sk = ((doc?.features ?? []) as unknown as Array<{ id: string; type: string }>).find((f) => f.type === 'sketch' && f.id === sketchId);
  return !!sk && sketchOpenChains(sk as never).length > 0;
};

/** The hint that replaces the dead-end "profile is not closed" error: three one-click ways out. */
function OpenProfileCard(p: { info: OpenProfile; eff: Wire; change: Change; revolve: boolean; doc: PartDoc | null; actions?: ThinActions }): JSX.Element {
  const { info, eff, change } = p;
  const g = info.gap;
  const d = g ? String(Math.round(g.distance * 100) / 100) : '';
  const fix = gapSummary(p.doc, info.sketchId);
  const fixable = fix.joined + fix.duplicates > 0;
  return (
    <div class="fedit-card open-profile" role="status" data-card="open-profile">
      <div class="fedit-card-title">{t('opt.open.title')}</div>
      <div class="fedit-card-body">{g ? t(g.near ? 'opt.open.gapNear' : 'opt.open.gap', { d }) : t('opt.open.body')}</div>
      {info.chains.length === 1 && !p.revolve ? <div class="fedit-card-body" data-note="rib">{t('opt.open.rib')}</div> : null}
      <div class="fedit-card-actions">
        <button type="button" class="fedit-card-btn" data-act="thin" onClick={() => change(patchThinOn(eff, p.doc, true))}>{t('opt.open.thin')}</button>
        <button type="button" class="fedit-card-btn" data-act="join" disabled={!fixable || !p.actions} title={fixable ? t('opt.open.joinTip', { j: fix.joined, d: fix.duplicates }) : t('opt.open.noJoin')} onClick={() => p.actions?.joinGaps(info.sketchId)}>{t('opt.open.join')}</button>
        <button type="button" class="fedit-card-btn" data-act="close" disabled={!g || !p.actions} title={g ? undefined : t('opt.open.noGap')} onClick={() => p.actions?.closeWithLine(info.sketchId)}>{t('opt.open.close')}</button>
        {!p.revolve ? <button type="button" class="fedit-card-btn" data-act="surface" disabled={!p.actions} onClick={() => p.actions?.asSurface()}>{t('opt.open.surface')}</button> : null}
      </div>
    </div>
  );
}

function ThinSection(p: { eff: Wire; change: Change; doc: PartDoc | null; actions?: ThinActions }): JSX.Element {
  const { eff, change } = p;
  const thin = thinOf(eff);
  const info = thin ? null : openProfile(p.doc, eff.sketch);
  return (
    <>
      {info ? <OpenProfileCard info={info} eff={eff} change={change} revolve={eff.type === 'revolve'} doc={p.doc} actions={p.actions} /> : null}
      <Section id="thin" title={t('opt.section.thin')}>
        <Check name="thin" label={t('opt.thin.on')} value={!!thin} onChange={(v) => change(patchThinOn(eff, p.doc, v))} />
        {thin ? <>
          <Num name="thin.thickness" label={t('opt.thin.thickness')} value={thin.thickness} unit="mm" onChange={(v) => change(patchThin(eff, 'thickness', v))} />
          <Segmented<ThinSide> name="thin.side" label={t('opt.thin.side')} value={thin.side} choices={THIN_SIDES} text={(c) => t('opt.thin.side.' + c)} icon={(c) => SIDE_ICON[c]} onChange={(v) => change(patchThin(eff, 'side', v))} />
          {thin.side === 'both' ? <Num name="thin.thickness2" label={t('opt.thin.thickness2')} value={thin.thickness2 ?? thin.thickness} unit="mm" onChange={(v) => change(patchThin(eff, 'thickness2', v))} /> : null}
          {hasOpenChain(p.doc, eff.sketch) ? <Segmented<ThinEnds> name="thin.ends" label={t('opt.thin.ends')} value={thin.ends} choices={THIN_ENDS} text={(c) => t('opt.thin.ends.' + c)} onChange={(v) => change(patchThin(eff, 'ends', v))} /> : null}
          <Segmented<ThinCorner> name="thin.cornerStyle" label={t('opt.thin.corner')} value={thin.cornerStyle} choices={THIN_CORNERS} text={(c) => t('opt.thin.corner.' + c)} onChange={(v) => change(patchThin(eff, 'cornerStyle', v))} />
        </> : null}
      </Section>
    </>
  );
}

/** "Tangent chain" (fillet and chamfer): on, the edges that continue the picked ones tangentially are rounded too. Switching it re-applies the choice to the feature's own edge list when it came from a known pick.
 *  Switched on for an edge list of unknown origin (picked with the chain off, or in an earlier session), the chain is followed from that list on the body the feature is applied to. */
function TangentChain(p: { eff: Wire; change: Change; actions?: ThinActions }): JSX.Element {
  const [on, setOn] = useState(tangentChainOn());
  const pick = roundPickOf(p.eff.edges);
  const added = pick && Array.isArray(p.eff.edges) ? Math.max(0, p.eff.edges.length - pick.seeds.length) : 0;
  const total = Array.isArray(p.eff.edges) ? p.eff.edges.length : 0;
  const toggle = (v: boolean) => {
    setTangentChain(v); setOn(v);
    if (pick) { p.change({ edges: v ? pick.all : pick.seeds }); return; }
    const seeds = p.eff.edges;
    if (v && Array.isArray(seeds) && p.actions?.chainEdges) {
      void p.actions.chainEdges(p.eff).then((all) => {
        if (!all || all.length <= seeds.length || !tangentChainOn()) return;
        rememberRoundPick(seeds, all);
        p.change({ edges: all });
      }).catch(() => { /* the body could not be built: the list stays as picked */ });
    }
  };
  return (
    <>
      <Check name="tangentChain" label={t('opt.round.chain')} value={on} onChange={toggle} />
      {total > 0 ? <div class="fedit-note" data-path="roundTotal">{total === 1 ? t('opt.round.total.one') : t('opt.round.total', { n: String(total) })}</div> : null}
      {added > 0 ? <div class="fedit-note" data-path="tangentChainNote">{t('opt.round.chain.added', { n: String(added) })}</div> : null}
    </>
  );
}

function ChamferOptions(p: { eff: Wire; change: Change; actions?: ThinActions }): JSX.Element {
  const { eff, change } = p;
  const type = chamferTypeOf(eff);
  const first = type === 'equal' ? t('opt.chamfer.distance') : t('opt.chamfer.distance1');
  const blend = useBlendOptions(eff, 'chamfer', p.actions);
  const why = chamferRefusal(blend, type);
  // the edges of a ring may list their two faces in a mixed order: measure distance 1 on the face they all border, kept up to date as picks change
  const sided = type === 'distances' || type === 'angle'; const common = sided ? commonPickFace(eff) : null;
  useEffect(() => { if (common && eff.face !== common) change({ face: common }); }, [common, eff.face]);
  return (
    <Section id="chamfer" title={t('opt.section.chamfer')}>
      <Select name="chamferType" label={t('opt.chamfer.type')} value={type} options={CHAMFER_TYPES.map((c): [string, string] | [string, string, string] => { const r = chamferRefusal(blend, c); return r ? [c, t('opt.chamfer.type.' + c), r] : [c, t('opt.chamfer.type.' + c)]; })} onChange={(v) => change(patchChamferType(eff, v as ChamferType))} />
      {why ? <div class="fedit-note" data-path="blendWhy">{why}</div> : null}
      {type !== 'variable' ? <Num name="distance" label={first} value={eff.distance} unit="mm" onChange={(v) => change({ distance: v })} /> : <><Num name="startDistance" label={t('opt.chamfer.startDistance')} value={eff.startDistance} unit="mm" onChange={(v) => change({ startDistance: v })} /><Num name="endDistance" label={t('opt.chamfer.endDistance')} value={eff.endDistance} unit="mm" onChange={(v) => change({ endDistance: v })} /></>}
      {type === 'distances' ? <Num name="distance2" label={t('opt.chamfer.distance2')} value={eff.distance2} unit="mm" onChange={(v) => change({ distance2: v })} /> : null}
      {type === 'angle' ? <Num name="angle" label={t('opt.chamfer.angle')} value={eff.angle} unit="°" onChange={(v) => change({ angle: v })} /> : null}
      {sided ? <Check name="flip" label={t('opt.chamfer.flip')} value={eff.flip === true} onChange={(v) => change({ flip: v ? true : null })} /> : null}
      <TangentChain eff={eff} change={change} actions={p.actions} /><BlendExtras eff={eff} change={change} />
    </Section>
  );
}

/** A face name for a full round, taken from the view with Pick (a face name, shown read-only). */
function FaceField(p: { name: string; label: string; value: unknown; picking: boolean; onPick?(path: string): void }): JSX.Element {
  const text = typeof p.value === 'string' ? p.value : '';
  return (
    <label class={'fedit-fld ref' + (p.picking ? ' picking' : '') + (text ? '' : ' missing')} data-path={p.name}>
      <span class="fedit-fld-label">{p.label}</span>
      <span class="fedit-ref">
        <input type="text" value={text} readonly />
        {p.onPick ? <button type="button" class={'fedit-pick' + (p.picking ? ' on' : '')} aria-pressed={p.picking} onClick={() => p.onPick!(p.name)}>{p.picking ? t('ui.editor.pickDone') : t('ui.editor.pick', undefined, 'Pick')}</button> : null}
      </span>
    </label>
  );
}

/** What the kernel says the picked edges take (profiles, variable radius, full round), asked again when the picked edges change; null until it answers or without a kernel. */
function useBlendOptions(eff: Wire, kind: 'fillet' | 'chamfer', actions?: ThinActions): BlendOptionsReply | null {
  const picks = Array.isArray(eff.edges) ? eff.edges.filter((e) => e && typeof e === 'object') : [];
  const key = JSON.stringify(picks) + '|' + String(eff.id ?? '');
  const [reply, setReply] = useState<BlendOptionsReply | null>(null);
  useEffect(() => {
    if (!actions?.blendOptions || !picks.length) { setReply(null); return; }
    let live = true;
    // a run of picks asks once, after the last one (each ask builds the document up to the feature)
    const timer = setTimeout(() => { actions.blendOptions!(kind, picks, typeof eff.id === 'string' ? eff.id : undefined).then((r) => { if (live) setReply(r); }).catch(() => { if (live) setReply(null); }); }, 450);
    return () => { live = false; clearTimeout(timer); };
  }, [key, kind, !!actions?.blendOptions]);
  return reply;
}

function FilletOptions(p: { eff: Wire; change: Change; actions?: ThinActions; pickingPath?: string | null; onPick?(path: string): void }): JSX.Element {
  const { eff, change } = p;
  if (filletFullRound(eff)) {
    return (
      <Section id="fillet" title={t('opt.section.fillet')} help={t('opt.fillet.fullRoundNote')}>
        <Check name="filletType" label={t('opt.fillet.fullRound')} value onChange={(v) => change(patchFilletFullRound(eff, v))} />
        {FULL_ROUND_FACES.map((k: FullRoundFace) => <FaceField key={k} name={k} label={t('opt.fillet.' + k)} value={eff[k]} picking={p.pickingPath === k} onPick={p.onPick} />)}
      </Section>
    );
  }
  const variable = filletVariable(eff);
  const twoDist = filletDistances(eff);
  const dists = distancesOf(eff);
  const blend = useBlendOptions(eff, 'fillet', p.actions);
  const profile = filletProfileOf(eff);
  const chord = profile === 'chord';
  const cornerWhy = cornerStyleRefusal(blend);
  return (
    <Section id="fillet" title={t('opt.section.fillet')}>
      <Check name="filletType" label={t('opt.fillet.variable')} value={variable} disabled={!!filletRefusal(blend, 'variableRadius') && !variable} why={filletRefusal(blend, 'variableRadius')} onChange={(v) => change(patchFilletVariable(eff, v))} />
      <Check name="twoDistances" label={t('opt.fillet.distances')} value={twoDist} disabled={!!filletRefusal(blend, 'distances') && !twoDist} why={filletRefusal(blend, 'distances')} onChange={(v) => change(patchFilletDistances(eff, v))} />
      <Check name="fullRound" label={t('opt.fillet.fullRound')} value={false} disabled={!!filletRefusal(blend, 'fullRound')} why={filletRefusal(blend, 'fullRound')} onChange={(v) => change(patchFilletFullRound(eff, v))} />
      {twoDist ? <>
        <Num name="distance" label={t('opt.fillet.distance1')} value={dists[0]} unit="mm" onChange={(v) => change(patchDistance(eff, 0, Number(v)))} />
        <Num name="distance2" label={t('opt.fillet.distance2')} value={dists[1]} unit="mm" onChange={(v) => change(patchDistance(eff, 1, Number(v)))} />
        <div class="fedit-note" data-testid="fillet-distances-note">{t('opt.fillet.distances.note')}</div>
      </> : null}
      {!twoDist && variable ? <>
        <VariableRadii eff={eff} change={change} chord={chord} />
      </> : null}
      {!twoDist && !variable ? <Num name="radius" label={t(chord ? 'opt.fillet.chord' : 'opt.fillet.radius')} value={eff.radius} unit="mm" onChange={(v) => change({ radius: v })} /> : null}
      <Select name="profile" label={t('opt.fillet.profile')} value={profile} options={FILLET_PROFILES.map((f): [string, string] | [string, string, string] => { const why = profileRefusal(blend, f); return why ? [f, t('opt.fillet.profile.' + f), why] : [f, t('opt.fillet.profile.' + f)]; })} onChange={(v) => change(patchFilletProfile(eff, v as FilletProfile))} />
      {profile === 'conic' ? <Num name="rho" label={t('opt.fillet.rho')} value={eff.rho ?? 0.5} unit="" onChange={(v) => change({ rho: v })} /> : null}
      {profile === 'curvature' ? <Num name="shape" label={t('opt.fillet.shape')} value={eff.shape ?? 0.5} unit="" onChange={(v) => change({ shape: v })} /> : null}
      <Select name="cornerStyle" label={t('opt.fillet.cornerStyle')} value={cornerStyleOf(eff)} disabled={!!cornerWhy && cornerStyleOf(eff) === 'mitre'} why={cornerWhy} options={CORNER_STYLES.map((c): [string, string] => [c, t('opt.fillet.cornerStyle.' + c)])} onChange={(v) => change(cornerStylePatch(v))} />
      {[profileRefusal(blend, profile), filletRefusal(blend, 'variableRadius'), cornerWhy].filter(Boolean).slice(0, 1).map((why) => <div key={why} class="fedit-note" data-path="blendWhy">{why}</div>)}
      <TangentChain eff={eff} change={change} actions={p.actions} /><BlendExtras eff={eff} change={change} setback />
    </Section>
  );
}

/** Which side of the sketch plane the rib's thickness goes to (the kernel's `side`; both is the default and is not written). */
export const RIB_SIDES = ['both', 'right', 'left'] as const;
export const ribSideOf = (v: unknown): (typeof RIB_SIDES)[number] => (v === 'right' || v === 'left' ? v : 'both');
/** A rib's optional size (fillet radius, draft angle): empty or 0 removes the field, so the rib stays what it was. */
export const ribSizePatch = (key: 'fillet' | 'draft', v: number | string): Wire => ({ [key]: v === '' || v === 0 || v === '0' ? null : v });

/** Rib: the side of the sketch plane the thickness goes to, a round on the free edge, a taper of the two sides, and the bodies it grows to. */
function RibOptions(p: { eff: Wire; change: Change; doc: PartDoc | null }): JSX.Element {
  return (
    <Section id="rib" title={t('opt.section.rib')}>
      <Select name="side" label={t('opt.rib.side')} value={ribSideOf(p.eff.side)} options={RIB_SIDES.map((v): [string, string] => [v, t('opt.rib.side.' + v)])} onChange={(v) => p.change({ side: v === 'both' ? null : v })} />
      <Num name="fillet" label={t('opt.rib.fillet')} value={p.eff.fillet ?? 0} unit="mm" onChange={(v) => p.change(ribSizePatch('fillet', v))} />
      <Num name="draft" label={t('opt.rib.draft')} value={p.eff.draft ?? 0} unit="°" plain onChange={(v) => p.change(ribSizePatch('draft', v))} />
      <CutFrom eff={p.eff} change={p.change} doc={p.doc} label={t('opt.rib.target')} allLabel={t('opt.rib.target.all')} />
    </Section>
  );
}

/** The walls a shell gives some faces of their own: `[{ face, thickness }]`, empty when none (then the field is not written). */
export const shellOwnWalls = (eff: Wire): Array<{ face: string; thickness: number | string }> =>
  (Array.isArray(eff.faceThickness) ? eff.faceThickness : []).filter((r): r is { face: string; thickness: number | string } => !!r && typeof r === 'object' && typeof (r as { face?: unknown }).face === 'string');
export const shellWallsPatch = (rows: Array<{ face: string; thickness: number | string }>): Wire => ({ faceThickness: rows.length ? rows : null });

/** The faces to give an own wall, from what is selected in the view. The body on screen is the shelled one, whose faces carry a split suffix (`F2.S.e3~2` is a piece of `F2.S.e3`)
 *  and include the walls the shell itself made; the kernel resolves the names of the body the shell is applied to, so the suffix goes, the shell's own faces are left out, and a face already
 *  listed or left open is not added again. */
export function shellWallFaces(selected: string[], shellId: string, open: string[], have: string[]): string[] {
  const out: string[] = [];
  for (const n of selected) {
    if (n.startsWith(shellId + '.')) continue;
    const base = n.replace(/~\d+$/, '');
    if (!open.includes(base) && !have.includes(base) && !out.includes(base)) out.push(base);
  }
  return out;
}

/** Shell: one wall thickness for every face, an own thickness for chosen faces (inward shells; a face left open has no wall to give one to), and the open faces
 *  themselves (the Faces field above). The faces for an own wall are the ones selected in the view when Add is pressed. */
function ShellOptions(p: { eff: Wire; change: Change; actions?: ThinActions }): JSX.Element {
  const { eff, change } = p;
  const rows = shellOwnWalls(eff);
  const open = new Set(Array.isArray(eff.faces) ? (eff.faces as unknown[]).map(String) : []);
  const have = new Set(rows.map((r) => r.face));
  const add = (): void => {
    const picked = shellWallFaces(p.actions?.selectedFaces?.() ?? [], String(eff.id ?? ''), [...open], [...have]);
    if (picked.length) change(shellWallsPatch([...rows, ...picked.map((face) => ({ face, thickness: (eff.thickness ?? 1) as number | string }))]));
  };
  return (
    <Section id="shell" title={t('opt.section.shell')}>
      <Num name="thickness" label={t('opt.shell.thickness')} value={eff.thickness} unit="mm" onChange={(v) => change({ thickness: v })} />
      <Check name="outward" label={t('opt.shell.outward')} value={eff.outward} onChange={(v) => change({ outward: v ? true : null })} />
      {eff.outward ? null : (
        <div class="fedit-order" data-path="faceThickness">
          <div class="fedit-fld-label">{t('opt.shell.own')}</div>
          <div class="fedit-note">{t('opt.shell.ownNote')}</div>
          {rows.map((r, i) => (
            <div key={r.face}>
            <div class="fedit-order-row" data-index={i}>
              <Num name={`faceThickness.${i}.thickness`} label={r.face} value={r.thickness} unit="mm" onChange={(v) => change(shellWallsPatch(rows.map((x, j) => (j === i ? { ...x, thickness: v } : x))))} />
              <button type="button" class="fedit-mini" data-act="remove" title={t('opt.order.remove')} aria-label={t('opt.order.remove')} onClick={() => change(shellWallsPatch(rows.filter((_, j) => j !== i)))}>×</button>
            </div>
              {!(Number(r.thickness) > 0) ? <div class="fedit-note warn" role="alert" data-testid="own-wall-bad">{t('opt.shell.ownBad')}</div> : null}
            </div>
          ))}
          <button type="button" class="fedit-pick" data-act="add-own-wall" onClick={add}>{t('opt.shell.ownAdd')}</button>
        </div>
      )}
    </Section>
  );
}

// ---- surfaces: loft, sweep, fill, extend, knit, trim ----

/** One sketch drop-down (with a blank entry when `blank` is given). */
function SketchSelect(p: { value: string; list: SketchInfo[]; blank?: string; onChange(id: string): void; name: string }): JSX.Element {
  const known = p.list.some((s) => s.id === p.value);
  return (
    <select data-path={p.name} value={p.value} onChange={(e) => p.onChange((e.currentTarget as HTMLSelectElement).value)}>
      {p.blank !== undefined ? <option value="">{p.blank}</option> : null}
      {!known && p.value ? <option value={p.value}>{p.value}</option> : null}
      {p.list.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  );
}

/** An ordered list of sketches: a drop-down per row, up / down / remove buttons, and an add button. */
function SketchList(p: { name: string; label: string; ids: string[]; list: SketchInfo[]; min: number; addLabel: string; onChange(ids: string[]): void }): JSX.Element {
  const free = nextFree(p.list.map((s) => s.id), p.ids);
  return (
    <div class="fedit-order" data-path={p.name}>
      <div class="fedit-fld-label">{p.label}</div>
      {p.ids.map((id, i) => (
        <div class="fedit-order-row" key={i} data-index={i}>
          <span class="fedit-order-n">{i + 1}</span>
          <SketchSelect name={`${p.name}.${i}`} value={id} list={p.list} onChange={(v) => p.onChange(replaceAt(p.ids, i, v))} />
          <button type="button" class="fedit-mini" data-act="up" disabled={i === 0} title={t('opt.order.up')} aria-label={t('opt.order.up')} onClick={() => p.onChange(move(p.ids, i, -1))}>↑</button>
          <button type="button" class="fedit-mini" data-act="down" disabled={i === p.ids.length - 1} title={t('opt.order.down')} aria-label={t('opt.order.down')} onClick={() => p.onChange(move(p.ids, i, 1))}>↓</button>
          <button type="button" class="fedit-mini" data-act="remove" disabled={p.ids.length <= p.min} title={t('opt.order.remove')} aria-label={t('opt.order.remove')} onClick={() => p.onChange(removeAt(p.ids, i))}>×</button>
        </div>
      ))}
      <button type="button" class="fedit-pick" data-act="add" disabled={!free} onClick={() => free && p.onChange([...p.ids, free])}>{p.addLabel}</button>
    </div>
  );
}

/** Twist of a loft between two flat sections (kernel `twist`: degrees of total turn, or "auto" for the smallest turn that matches the corners; 0 or none = plain loft). */
function LoftTwist(p: { eff: Wire; change: Change }): JSX.Element {
  const tw = p.eff.twist;
  const mode = tw === 'auto' ? 'auto' : typeof tw === 'number' && tw !== 0 ? 'deg' : 'none';
  return (
    <>
      <Select name="twistMode" label={t('opt.loft.twist')} value={mode} options={[['none', t('opt.loft.twist.none')], ['auto', t('opt.loft.twist.auto')], ['deg', t('opt.loft.twist.deg')]] as Array<[string, string]>}
        onChange={(v) => p.change({ twist: v === 'auto' ? 'auto' : v === 'deg' ? (typeof tw === 'number' && tw !== 0 ? tw : 90) : null })} />
      {mode === 'deg' ? <Num name="twist" label={t('opt.loft.twistDeg')} value={tw as number} unit="°" plain onChange={(v) => { const a = Number(v); if (Number.isFinite(a) && a !== 0) p.change({ twist: a }); }} /> : null}
    </>
  );
}

function LoftOptions(p: { eff: Wire; change: Change; doc: PartDoc | null; pickingPath?: string | null; onPick?(path: string): void }): JSX.Element {
  const { eff, change } = p;
  const all = sketchInfos(p.doc);
  const surface = eff.surface === true;
  const profiles = loftProfiles(eff);
  const hasFaceSections = Array.isArray(eff.sketches) && (eff.sketches as unknown[]).some((x) => typeof x === 'object' && x !== null);   // sections picked as body faces (kernel twistloft): kept as they are
  const guides = loftGuides(eff);
  const profileChoices = all.filter((s) => !s.d3 && (surface ? s.closed || s.open : s.closed || s.point) || profiles.includes(s.id)).map((s) => (s.point ? { ...s, name: `${t('opt.loft.pointTag')}: ${s.name}` } : s));
  const isPoint = (id: string) => all.some((s) => s.id === id && s.point);
  const issue = surface ? (profiles.some(isPoint) ? 'loftPointSurface' : null) : loftPointIssue(profiles, isPoint) ?? (guides.length && profiles.some(isPoint) ? 'loftPointGuides' : null);
  const autoOrder = surface ? null : loftAutoOrder(p.doc, profiles);
  const rails = loftCurveRails(p.doc, typeof eff.id === 'string' ? eff.id : undefined).map((c) => ({ ...c, closed: false, open: true, point: false }));   // curve features and 3D sketches: `{curve: id}`
  const guideChoices = [...all.filter((s) => !s.d3 && s.open && !profiles.includes(s.id)), ...rails];
  const centre = centreLineOf(eff);
  const centreChoices = [...all.filter((s) => !s.d3 && ((s.open && !profiles.includes(s.id) && !guides.includes(s.id)) || s.id === centre)), ...rails.filter((r) => !guides.includes(r.id))];
  const connectors = connectorsOf(eff, profiles.length);
  return (
    <>
      <Section id="loftProfiles" title={t('opt.loft.profiles')} help={t('opt.loft.pointHint')}>
        {hasFaceSections ? <div class="fedit-note" data-note="loftFaces">{t('opt.loft.faceSections', { n: String((eff.sketches as unknown[]).length) })}</div> : null}
        {!surface && p.onPick ? <button type="button" class={'fedit-pick' + (p.pickingPath === 'sections' ? ' on' : '')} data-act="pick-faces" aria-pressed={p.pickingPath === 'sections'} title={t('opt.loft.pickFacesNote')} onClick={() => p.onPick!('sections')}>{p.pickingPath === 'sections' ? t('ui.editor.pickDone') : t('opt.loft.pickFaces')}</button> : null}
        {!hasFaceSections ? <SketchList name="sketches" label={t('opt.loft.profilesNote')} ids={profiles} list={profileChoices} min={2} addLabel={t('opt.loft.addProfile')} onChange={(ids) => change({ sketches: ids })} /> : null}
        {!surface && autoOrder ? <div class="fedit-note fedit-warn" role="alert" data-note="loftOrder">{t('opt.loft.loftOrder')}<button type="button" data-act="auto-order" onClick={() => change({ sketches: autoOrder })}>{t('opt.loft.autoOrder')}</button></div> : null}
        {issue ? <div class="fedit-note fedit-warn" role="alert" data-note={issue}>{t('opt.loft.' + issue)}</div> : null}
      </Section>
      <Section id="loftGuides" title={t('opt.loft.guides')}>
        <SketchList name="guides" label={t('opt.loft.guidesNote')} ids={guides} list={guideChoices} min={0} addLabel={t('opt.loft.addGuide')} onChange={(ids) => change(guidesPatch(ids))} />
      </Section>
      <Section id="loftCentre" title={t('opt.loft.centreLine')} help={t('opt.loft.centreNote')}>
        <SketchSelect name="centreLine" value={centre} list={centreChoices} blank={t('opt.loft.centreNone')} onChange={(id) => change(centreLinePatch(id))} />
      </Section>
      <Section id="loftConnectors" title={t('opt.loft.connectors')} help={t('opt.loft.connectorsNote')}>
        {profiles.map((id, i) => (
          <label class="fedit-fld" data-path={'connectors.' + i} key={id + ':' + i}>
            <span class="fedit-fld-label">{t('opt.loft.connector', { name: all.find((s) => s.id === id)?.name ?? id })}</span>
            <input {...numberAttrs('positive')} type="number" min="0" max="1" step="0.05" placeholder={t('opt.loft.connectorAuto')} value={connectors[i] ?? ''}
              onChange={(e) => { const v = (e.currentTarget as HTMLInputElement).value; change(connectorPatch(eff, profiles.length, i, v === '' ? null : Number(v))); }} />
          </label>
        ))}
      </Section>
      {profiles.length >= 3 ? (
        <Section id="loftRails" title={t('opt.loft.rails')} help={t('opt.loft.railsNote')}>
          <label class="fedit-fld" data-path="railSmoothing">
            <span class="fedit-fld-label">{t('opt.loft.railsMode')}</span>
            <select value={eff.railSmoothing === 'local' || eff.railSmoothing === 'auto' ? eff.railSmoothing : 'natural'} aria-label={t('opt.loft.railsMode')} onChange={(e) => change({ railSmoothing: (e.currentTarget as HTMLSelectElement).value })}>
              {['natural', 'local', 'auto'].map((v) => <option key={v} value={v}>{t('opt.loft.rails.' + v)}</option>)}
            </select>
          </label>
        </Section>
      ) : null}
      <Section id="loftConditions" title={t('opt.loft.conditions')} help={t('opt.loft.conditionsNote')}>
        {profiles.length >= 2 ? (
          <>
            {guides.length || centre || profiles.some(isPoint) ? <div class="fedit-note fedit-warn" role="alert" data-note="conditionsPlain">{t('opt.loft.conditionsPlain')}</div> : null}
            {[0, profiles.length - 1].map((i) => {
              const c = loftCondition(eff, profiles.length, i);
              const set = (patch: Partial<LoftCond>) => change(loftConditionPatch(eff, profiles.length, i, { ...c, ...patch }));
              const name = all.find((s) => s.id === profiles[i])?.name ?? profiles[i];
              return (
                <div key={i} data-path={'conditions.' + i}>
                  <label class="fedit-fld" data-path={'conditions.' + i + '.type'}>
                    <span class="fedit-fld-label">{t(i === 0 ? 'opt.loft.condStart' : 'opt.loft.condEnd', { name })}</span>
                    <select value={c.type} aria-label={t(i === 0 ? 'opt.loft.condStart' : 'opt.loft.condEnd', { name })} onChange={(e) => set({ type: (e.currentTarget as HTMLSelectElement).value as LoftCond['type'] })}>
                      {LOFT_COND_TYPES.map((v) => <option key={v} value={v} disabled={!LOFT_COND_LIVE.includes(v)}>{t('opt.loft.cond.' + v) + (LOFT_COND_LIVE.includes(v) ? '' : ' ' + t('opt.loft.condSoon'))}</option>)}
                    </select>
                  </label>
                  {c.type === 'directional' ? (
                    <>
                      <Num name={'conditions.' + i + '.angle'} label={t('opt.loft.condAngle')} value={c.angle} unit="°" plain onChange={(v) => { const a = Number(v); if (Number.isFinite(a) && a > 0 && a < 180) set({ angle: a }); }} />
                      <Num name={'conditions.' + i + '.weight'} label={t('opt.loft.condWeight')} value={c.weight} unit="" plain onChange={(v) => { const w = Number(v); if (Number.isFinite(w) && w > 0) set({ weight: w }); }} />
                    </>
                  ) : null}
                </div>
              );
            })}
          </>
        ) : null}
      </Section>
      <Section id="loftOptions" title={t('opt.section.options')}>
        {!surface ? <LoftTwist eff={eff} change={change} /> : null}
        <Check name="surface" label={t('opt.loft.surface')} value={surface} onChange={(v) => change({ surface: v ? true : null })} />
        {!surface ? <Select name="op" label={t('opt.op')} value={opChoiceOf(eff.op)} options={opChoices().map((c) => [c, t('opt.op.' + c)] as [string, string])} onChange={(v) => change(opPatch(v as 'new' | 'add' | 'cut', eff, otherBodyNames(p.doc, eff)))} /> : null}
        {!surface && opChoiceOf(eff.op) === 'new' ? <BodyNameField eff={eff} change={change} /> : null}
        {!surface ? <BodyTarget eff={eff} change={change} doc={p.doc} /> : null}
      </Section>
    </>
  );
}

function ThickenOptions(p: { eff: Wire; change: Change; doc: PartDoc | null; actions?: ThinActions } & PickArgs): JSX.Element {
  const { eff, change } = p;
  const variable = thickenVariable(eff);
  const stops = stopsOf(eff);
  const axis = thickenAxisOf(eff);
  const axes: Array<[string, string]> = THICKEN_AXES.map(([k]): [string, string] => [k, t('opt.thicken.axis.' + k)]);
  if (axis === 'custom') axes.unshift(['custom', alongOf(eff).join(', ')]);
  return (
    <Section id="thickness" title={t('opt.section.thickness')} help={variable ? t('opt.thicken.stopsNote') : undefined}>
      <Check name="thicknessAt" label={t('opt.thicken.variable')} value={variable} onChange={(v) => change(patchThickenVariable(eff, v))} />
      {variable ? <>
        <Select name="along" label={t('opt.thicken.along')} value={axis} options={axes} onChange={(v) => change(patchThickenAxis(eff, v))} />
        {stops.map(([s, th], i) => (
          <div class="fedit-fld" data-path={'stop.' + i} key={i}>
            <Num name={'stop' + i + 's'} label={t('opt.thicken.stopAt')} value={s} unit="mm" plain onChange={(v) => change(patchStop(eff, i, 0, Number(v)))} />
            <Num name={'stop' + i + 't'} label={t('opt.thicken.stopThickness')} value={th} unit="mm" plain onChange={(v) => change(patchStop(eff, i, 1, Number(v)))} />
            <button type="button" class="fedit-pick" data-act="remove-stop" disabled={stops.length <= 2} onClick={() => change(removeStop(eff, i))}>{t('opt.thicken.removeStop')}</button>
          </div>
        ))}
        <button type="button" class="fedit-pick" data-act="add-stop" disabled={stops.length >= MAX_STOPS} onClick={() => change(addStop(eff))}>{t('opt.thicken.addStop')}</button>
      </> : <><Num name="thickness" label={t('opt.thicken.thickness')} value={eff.thickness} unit="mm" onChange={(v) => change({ thickness: v })} /><ThickenMax eff={eff} actions={p.actions} /></>}
    </Section>
  );
}

function SweepOptions(p: { eff: Wire; change: Change; doc: PartDoc | null }): JSX.Element {
  const { eff, change } = p;
  const all = sketchInfos(p.doc);
  const profile = typeof eff.sketch === 'string' ? eff.sketch : '';
  const path = pathOf(eff);
  const guides = sweepGuides(eff);
  const guideSketches = all.filter((s) => !s.d3 && s.id !== profile && s.id !== path);
  const setGuide = (i: number, g: CurveRef) => change(sweepGuidesPatch(replaceAt(guides, i, g)));
  const addGuide = () => {
    const sk = guideSketches.find((s) => !guides.some((g) => g.sketch === s.id));
    const entity = sk ? curveEntities(p.doc, sk.id)[0] : undefined;
    if (sk && entity) change(sweepGuidesPatch([...guides, { sketch: sk.id, entity }]));
  };
  return (
    <>
      <Section id="sweepProfile" title={t('opt.sweep.profile')}>
        <label class="fedit-fld" data-path="sketch"><span class="fedit-fld-label">{t('opt.sweep.profileSketch')}</span>
          <SketchSelect name="sketch" value={profile} list={all.filter((s) => s.closed || s.id === profile)} onChange={(v) => change({ sketch: v })} /></label>
        <label class="fedit-fld" data-path="path"><span class="fedit-fld-label">{t('opt.sweep.pathSketch')}</span>
          <select data-path="path" value={sweepPathValue(eff)} onChange={(e) => change(sweepPathPatch((e.currentTarget as HTMLSelectElement).value))}>
            <option value="">{t('opt.none')}</option>
            {sweepPathChoices(p.doc, String(eff.id ?? ''), eff, all.filter((s) => (s.open || s.id === path) && s.id !== profile)).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select></label>
      </Section>
      <Section id="sweepGuides" title={t('opt.sweep.guides')}>
        <div class="fedit-order" data-path="guides">
          <div class="fedit-fld-label">{t('opt.sweep.guidesNote')}</div>
          {guides.map((g, i) => (
            <div class="fedit-order-row" key={i} data-index={i}>
              <span class="fedit-order-n">{i + 1}</span>
              <SketchSelect name={`guides.${i}`} value={g.sketch} list={guideSketches} onChange={(id) => setGuide(i, { sketch: id, entity: curveEntities(p.doc, id)[0] ?? g.entity })} />
              {curveEntities(p.doc, g.sketch).length > 1 ? (
                <select data-path={`guides.${i}.entity`} value={g.entity} onChange={(e) => setGuide(i, { sketch: g.sketch, entity: (e.currentTarget as HTMLSelectElement).value })}>
                  {curveEntities(p.doc, g.sketch).map((id) => <option key={id} value={id}>{id}</option>)}
                </select>
              ) : null}
              <button type="button" class="fedit-mini" data-act="remove" title={t('opt.order.remove')} aria-label={t('opt.order.remove')} onClick={() => change(sweepGuidesPatch(removeAt(guides, i)))}>×</button>
            </div>
          ))}
          <button type="button" class="fedit-pick" data-act="add" disabled={!guideSketches.length} onClick={addGuide}>{t('opt.sweep.addGuide')}</button>
        </div>
        {guides.length ? <Select name="guideMode" label={t('opt.sweep.guideMode')} value={typeof eff.guideMode === 'string' ? eff.guideMode : 'scale'} options={[['scale', t('opt.sweep.guideMode.scale')], ['turn', t('opt.sweep.guideMode.turn')], ['stretch', t('opt.sweep.guideMode.stretch')]]} onChange={(v) => change({ guideMode: v === 'scale' ? undefined : v })} /> : null}
      </Section>
      <Section id="sweepOptions" title={t('opt.section.options')}>
        {!guides.length && (sweepTwistable(p.doc, eff) || (typeof eff.twist === 'number' && eff.twist !== 0)) ? <Num name="twist" label={t('opt.sweep.twist')} value={typeof eff.twist === 'number' ? eff.twist : 0} unit="°" onChange={(v) => change({ twist: Number(v) ? v : null })} /> : null}
        <Select name="op" label={t('opt.op')} value={opChoiceOf(eff.op)} options={opChoices().map((c) => [c, t('opt.op.' + c)] as [string, string])} onChange={(v) => change(opPatch(v as 'new' | 'add' | 'cut', eff, otherBodyNames(p.doc, eff)))} />
        {opChoiceOf(eff.op) === 'new' ? <BodyNameField eff={eff} change={change} /> : null}
        <BodyTarget eff={eff} change={change} doc={p.doc} />
      </Section>
    </>
  );
}

type PickArgs = { pickingPath?: string | null; onPick?(path: string): void };

/** The object a To object direction reaches: a plane, an earlier Plane feature, or a face picked in the viewport (Pick). */
function ToObjectField(p: { eff: Wire; change: Change; doc: PartDoc | null; sfx: Sfx } & PickArgs): JSX.Element {
  const name = 'to' + p.sfx;
  const picking = p.pickingPath === name;
  return (
    <label class={'fedit-fld ref' + (picking ? ' picking' : '')} data-path={name}>
      <span class="fedit-fld-label">{t('opt.pattern.to')}</span>
      <span class="fedit-ref">
        <select value={toValue(p.eff[name])} onChange={(e) => p.change(toPatch(p.sfx, (e.currentTarget as HTMLSelectElement).value, p.eff[name]))}>
          {toChoices(p.doc, String(p.eff.id ?? ''), p.eff[name]).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        {p.onPick ? <button type="button" class={'fedit-pick' + (picking ? ' on' : '')} aria-pressed={picking} title={t('opt.pattern.toPick')} onClick={() => p.onPick!(name)}>{picking ? t('ui.editor.pickDone') : t('ui.editor.pick', undefined, 'Pick')}</button> : null}
      </span>
    </label>
  );
}

/** One direction of a linear pattern (Direction 1, or Direction 2 with its None choice): axis, count, distance type and its value, reverse. */
function PatternDirection(p: { eff: Wire; change: Change; doc: PartDoc | null; sfx: Sfx } & PickArgs): JSX.Element {
  const { eff, change, sfx } = p;
  const k = (b: string) => b + sfx;
  const type = distanceTypeOf(eff, sfx);
  const ax = dirChoiceOf(eff, sfx);
  const axes: Array<[string, string]> = [...AXES.map((a): [string, string] => [a, t('opt.pattern.axis.' + a)]), ['vector', t('opt.pattern.dir.vector')]];
  const ref = refLabel(eff[k('dir')]);
  if (ref) axes.push(['ref', t('opt.pattern.dir.' + ref.kind, { id: ref.text })]);
  const picking = p.pickingPath === k('dir');
  const vec = dirVectorOf(eff, sfx);
  return (
    <Section id={'patternDir' + (sfx || '1')} title={t(sfx ? 'opt.pattern.dir2' : 'opt.pattern.dir1')}>
      <label class={'fedit-fld ref' + (picking ? ' picking' : '')} data-path={k('dir')}>
        <span class="fedit-fld-label">{t('opt.pattern.direction')}</span>
        <span class="fedit-ref">
          <select value={ax || (sfx ? '' : 'x')} onChange={(e) => {
            const v = (e.currentTarget as HTMLSelectElement).value;
            if (v === 'ref') return;
            change(sfx ? patchDir2(eff, v as Axis | 'vector' | '') : patchDirChoice(eff, '', v as Axis | 'vector'));
          }}>
            {(sfx ? [['', t('opt.pattern.dirNone')] as [string, string], ...axes] : axes).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          {p.onPick && (!sfx || ax) ? <button type="button" class={'fedit-pick' + (picking ? ' on' : '')} aria-pressed={picking} title={t('opt.pattern.dirPick')} onClick={() => p.onPick!(k('dir'))}>{picking ? t('ui.editor.pickDone') : t('ui.editor.pick', undefined, 'Pick')}</button> : null}
        </span>
      </label>
      {ax === 'vector' ? (
        <>
          {['x', 'y', 'z'].map((c, i) => <Num key={c} name={k('dir') + '.' + c} label={t('opt.pattern.vec.' + c)} value={vec[i]} unit="" plain onChange={(v) => change(patchDirVector(eff, sfx, i, v))} />)}
          <div class="fedit-hint-line">{t(vectorIsZero(vec) ? 'opt.pattern.vecZero' : 'opt.pattern.vecNote')}</div>
        </>
      ) : null}
      {ax === 'ref' ? <div class="fedit-hint-line">{t('opt.pattern.dirRefNote')}</div> : null}
      {sfx && !ax ? null : (
        <>
          <Num name={k('count')} label={t('opt.pattern.count')} value={eff[k('count')]} unit="" onChange={(v) => change({ [k('count')]: v })} />
          <Select name={k('distanceType')} label={t('opt.pattern.distanceType')} value={type} options={DISTANCE_TYPES.map((d): [string, string] => [d, t('opt.pattern.distanceType.' + d)])}
            onChange={(v) => change(patchDistanceType(eff, sfx, v as DistanceType))} />
          {type === 'spacing' ? <Num name={k('spacing')} label={t('opt.pattern.spacing')} value={eff[k('spacing')]} unit="mm" onChange={(v) => change({ [k('spacing')]: v })} /> : null}
          {type === 'extent' ? <Num name={k('extent')} label={t('opt.pattern.extent')} value={eff[k('extent')]} unit="mm" onChange={(v) => change({ [k('extent')]: v })} /> : null}
          {type === 'toObject' ? (
            <>
              <ToObjectField {...p} />
              <Num name={k('toOffset')} label={t('opt.pattern.toOffset')} value={eff[k('toOffset')] ?? 0} unit="mm" onChange={(v) => change({ [k('toOffset')]: Number(v) === 0 ? null : v })} />
              <div class="fedit-hint-line">{t('opt.pattern.toNote')}</div>
            </>
          ) : (
            <Check name={k('reverse')} label={t('opt.pattern.reverse')} value={eff[k('reverse')]} onChange={(v) => change({ [k('reverse')]: v ? true : sfx ? null : false })} />
          )}
        </>
      )}
    </Section>
  );
}

/** A path pattern: the path sketch, the count and spacing (or extent) along it, where the seed sits, flip and orientation. */
function PathPatternFields(p: { eff: Wire; change: Change; doc: PartDoc | null }): JSX.Element {
  const { eff, change } = p;
  const all = sketchInfos(p.doc);
  const path = pathOf(eff);
  const type = distanceTypeOf(eff);
  const mode = startModeOf(eff);
  return (
    <Section id="pathPattern" title={t('opt.pattern.path')}>
      <label class="fedit-fld" data-path="path"><span class="fedit-fld-label">{t('opt.pattern.pathSketch')}</span>
        <SketchSelect name="path" value={path} list={all.filter((s) => s.open || s.id === path)} blank={t('opt.none')} onChange={(v) => change(pathPatch(v))} /></label>
      <Num name="count" label={t('opt.pattern.count')} value={eff.count} unit="" onChange={(v) => change({ count: v })} />
      <Select name="distanceType" label={t('opt.pattern.distanceType')} value={type} options={PATH_DISTANCE_TYPES.map((d): [string, string] => [d, t('opt.pattern.distanceType.' + d)])}
        onChange={(v) => change(patchDistanceType(eff, '', v as DistanceType))} />
      {type === 'extent'
        ? <Num name="extent" label={t('opt.pattern.extent')} value={eff.extent} unit="mm" onChange={(v) => change({ extent: v })} />
        : <Num name="spacing" label={t('opt.pattern.spacing')} value={eff.spacing} unit="mm" onChange={(v) => change({ spacing: v })} />}
      <Select name="startMode" label={t('opt.pattern.startMode')} value={mode} options={[['distance', t('opt.pattern.startMode.distance')], ['fraction', t('opt.pattern.startMode.fraction')]]}
        onChange={(v) => change(patchStartMode(v as StartMode))} />
      {mode === 'fraction'
        ? <Num name="startFraction" label={t('opt.pattern.startFraction')} value={eff.startFraction ?? 0} unit="" onChange={(v) => change({ startFraction: v })} />
        : <Num name="start" label={t('opt.pattern.start')} value={eff.start ?? 0} unit="mm" onChange={(v) => change({ start: Number(v) === 0 ? null : v })} />}
      <Check name="flip" label={t('opt.pattern.flip')} value={eff.flip} onChange={(v) => change({ flip: v ? true : null })} />
      <Select name="orientation" label={t('opt.pattern.orientation')} value={orientationOf(eff)} options={ORIENTATIONS.map((o): [string, string] => [o, t('opt.pattern.orientation.' + o)])}
        onChange={(v) => change({ orientation: v === 'tangent' ? 'tangent' : null })} />
      <div class="fedit-hint-line">{t('opt.pattern.pathNote')}</div>
    </Section>
  );
}

/** The axis of a circular pattern: X / Y / Z (through the origin, or through the Axis point), a typed Direction, or an edge or round face picked in the view; the point on the axis is what puts a bolt circle away from the origin. */
function CircularAxis(p: { eff: Wire; change: Change } & PickArgs): JSX.Element {
  const { eff, change } = p;
  const st = axisStateOf(eff);
  const ref = refLabel(eff.axis);
  const choices: Array<[string, string]> = [...AXES.map((a): [string, string] => [a, t('opt.pattern.axis.' + a)]), ['custom', t('opt.pattern.axis.custom')]];
  if (ref) choices.push(['ref', t('opt.pattern.dir.' + ref.kind, { id: ref.text })]);
  const picking = p.pickingPath === 'axis';
  const comps = ['x', 'y', 'z'];
  return (
    <Section id="patternAxis" title={t('opt.pattern.axis')}>
      <label class={'fedit-fld ref' + (picking ? ' picking' : '')} data-path="axis">
        <span class="fedit-fld-label">{t('opt.pattern.axis')}</span>
        <span class="fedit-ref">
          <select value={st.choice} onChange={(e) => { const v = (e.currentTarget as HTMLSelectElement).value; if (v !== 'ref') change(patchAxisChoice(eff, v as Axis | 'custom')); }}>
            {choices.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          {p.onPick ? <button type="button" class={'fedit-pick' + (picking ? ' on' : '')} aria-pressed={picking} title={t('opt.pattern.axisPick')} onClick={() => p.onPick!('axis')}>{picking ? t('ui.editor.pickDone') : t('ui.editor.pick', undefined, 'Pick')}</button> : null}
        </span>
      </label>
      {st.choice === 'custom' ? comps.map((c, i) => <Num key={c} name={'axis.dir.' + c} label={t('opt.pattern.vec.' + c)} value={st.dir[i]} unit="" plain onChange={(v) => change(patchAxisPart(eff, 'dir', i, v))} />) : null}
      {st.choice === 'custom' && vectorIsZero(st.dir) ? <div class="fedit-hint-line">{t('opt.pattern.vecZero')}</div> : null}
      {st.choice !== 'ref' ? (
        <>
          {comps.map((c, i) => <Num key={c} name={'axis.point.' + c} label={t('opt.pattern.point.' + c)} value={st.point[i]} unit="mm" onChange={(v) => change(patchAxisPart(eff, 'point', i, v))} />)}
          <div class="fedit-hint-line">{t('opt.pattern.pointNote')}</div>
        </>
      ) : <div class="fedit-hint-line">{t('opt.pattern.axisRefNote')}</div>}
    </Section>
  );
}

/** Leave copies out of a pattern: one button per copy number (a long list is typed instead). The seed is copy 0 and always stays; leaving a copy out renumbers nothing. */
function SkipCopies(p: { eff: Wire; change: Change }): JSX.Element | null {
  const { eff, change } = p;
  const last = lastCopyOf(eff);
  const [text, setText] = useState<string | null>(null);
  if (last < 1) return null;
  const cur = skipOf(eff);
  const bad = text !== null ? parseSkip(text, last).bad : [];
  return (
    <Section id="patternSkip" title={t('opt.pattern.skip')}>
      {last <= SKIP_BUTTONS ? (
        <div class="fedit-skip" role="group" aria-label={t('opt.pattern.skip')} data-testid="pattern-skip">
          {Array.from({ length: last }, (_, i) => i + 1).map((k) => (
            <button key={k} type="button" class={'fedit-card-btn' + (cur.includes(k) ? ' on' : '')} aria-pressed={cur.includes(k)} data-copy={k} title={t(cur.includes(k) ? 'opt.pattern.skip.putBack' : 'opt.pattern.skip.leaveOut', { k })} onClick={() => change(toggleSkipPatch(eff, k))}>{k}</button>
          ))}
        </div>
      ) : (
        <label class="fedit-fld" data-path="skip"><span class="fedit-fld-label">{t('opt.pattern.skip.typed')}</span>
          <input type="text" value={text ?? skipText(cur)} aria-label={t('opt.pattern.skip.typed')} onInput={(e) => { const v = e.currentTarget.value; setText(v); change({ skip: parseSkip(v, last).skip.length ? parseSkip(v, last).skip : null }); }} onBlur={() => setText(null)} />
        </label>
      )}
      {bad.length ? <div class="fedit-hint-line warn" role="status" data-testid="pattern-skip-bad">{t('opt.pattern.skip.bad', { list: bad.join(', '), last })}</div> : null}
      <div class="fedit-hint-line">{t(cur.length ? 'opt.pattern.skip.some' : 'opt.pattern.skip.none', { n: cur.length, last })}</div>
      {cur.length ? <button type="button" class="fedit-card-btn" data-act="skip-clear" onClick={() => { setText(null); change(clearSkipPatch()); }}>{t('opt.pattern.skip.clear')}</button> : null}
    </Section>
  );
}
const SKIP_BUTTONS = 48;   // up to this many copies get a button each; more are typed

/** Pattern and mirror: the linear pattern's directions or the path pattern's path, the seeds as the user thinks of them ("Hole F4 + Thread F5") and the Carry threads switch. */
function PatternOptions(p: { eff: Wire; change: Change; doc: PartDoc | null } & PickArgs): JSX.Element | null {
  const features = (p.doc?.features ?? []) as unknown as Wire[];
  const infos = seedInfos(features, p.eff);
  const carry = carriesThreads(p.eff);
  const name = (type: string) => t('feature.' + type, undefined, type);
  const anyThread = features.some((f) => f.type === 'thread' && !f.suppressed);
  // A circular pattern turns about a world axis (through the origin, or through a point), a typed point + direction, or a picked edge or round face.
  const axisNode = p.eff.type === 'cpattern' ? <CircularAxis eff={p.eff} change={p.change} pickingPath={p.pickingPath} onPick={p.onPick} /> : null;
  const placeNode = p.eff.type === 'lpattern' ? (
    <>
      <PatternDirection {...p} sfx="" />
      <PatternDirection {...p} sfx="2" />
    </>
  ) : p.eff.type === 'curvepattern' ? <PathPatternFields {...p} /> : null;
  const skipNode = p.eff.type === 'lpattern' || p.eff.type === 'cpattern' || p.eff.type === 'curvepattern' ? <SkipCopies eff={p.eff} change={p.change} /> : null;
  if (!infos.length && !anyThread) return axisNode || placeNode || skipNode ? <>{axisNode}{placeNode}{skipNode}</> : null;
  return (
    <>
    {axisNode}
    {placeNode}
    {skipNode}
    <Section id="patternThreads" title={t('opt.pattern.threads')}>
      <div class="fedit-seeds" data-testid="pattern-seeds">
        {infos.map((i) => <div key={i.id} class="fedit-seed" data-seed={i.id}>{seedLabel(i, name)}</div>)}
      </div>
      <Check name="carryThreads" label={t('opt.pattern.carry')} value={carry} onChange={(v) => p.change(carryPatch(v))} />
      <div class="fedit-hint-line">{t(carry ? 'opt.pattern.carryOn' : 'opt.pattern.carryOff')}</div>
    </Section>
    </>
  );
}

function FillOptions(p: { eff: Wire; change: Change }): JSX.Element {
  const { eff, change } = p;
  const patch = patchOf(eff);
  const nSided = patch === 'nSided';
  return (
    <Section id="fill" title={t('opt.section.fill')}>
      <Select name="patch" label={t('opt.fill.patch')} value={patch} options={PATCHES.map((x): [string, string] => [x, t('opt.fill.patch.' + x)])} onChange={(v) => change(patchChoice(eff, v === 'nSided' ? 'nSided' : 'single'))} />
      <Select name="continuity" label={t('opt.fill.continuity')} value={continuityOf(eff)} options={continuitiesFor(patch).map((c): [string, string] => [c, t('opt.fill.continuity.' + c)])} onChange={(v) => change({ continuity: v })} />
      {nSided ? <Num name="patchTolerance" label={t('opt.fill.patchTolerance')} value={eff.patchTolerance ?? DEFAULT_PATCH_TOLERANCE} unit="mm" plain onChange={(v) => change({ patchTolerance: v })} /> : <Select name="fairing" label={t('opt.fill.fairing')} value={fairingOf(eff)} options={FAIRINGS.map((f): [string, string] => [f, t('opt.fill.fairing.' + f)])} onChange={(v) => change({ fairing: v === 'meowNURBS' ? null : v })} />}
      {!nSided ? <Num name="guideStrength" label={t('opt.fill.guideStrength')} value={typeof eff.guideStrength === 'number' ? eff.guideStrength : 0.5} unit="" plain onChange={(v) => change({ guideStrength: Math.min(1, Math.max(0, Number(v))) })} /> : null}
      <Check name="merge" label={t('opt.fill.merge')} value={eff.merge !== false} onChange={(v) => change({ merge: v })} />
      {nSided ? <div class="fedit-hint-line" data-note="nSided">{t('opt.fill.nSidedNote')}</div> : null}
    </Section>
  );
}

function KnitOptions(p: { eff: Wire; change: Change; doc: PartDoc | null }): JSX.Element {
  const { eff, change } = p;
  const all = surfaceInfos(p.doc, typeof eff.id === 'string' ? eff.id : undefined);
  const ids = knitIds(eff);
  const allIds = all.map((s) => s.id);
  return (
    <>
      <Section id="knitSurfaces" title={t('opt.knit.surfaces')}>
        {all.map((s) => (
          <Check key={s.id} name={`surfaces.${s.id}`} label={s.name} value={ids.includes(s.id)} onChange={() => change({ surfaces: toggleKnit(allIds, ids, s.id) })} />
        ))}
      </Section>
      <Section id="knit" title={t('opt.section.options')}>
        <Check name="solid" label={t('opt.knit.solid')} value={eff.solid === true} onChange={(v) => change({ solid: v ? true : null })} />
      </Section>
    </>
  );
}

function TrimOptions(p: { eff: Wire; change: Change; doc: PartDoc | null }): JSX.Element {
  const { eff, change } = p;
  const all = surfaceInfos(p.doc, typeof eff.id === 'string' ? eff.id : undefined);
  const target = typeof eff.surface === 'string' ? eff.surface : '';
  const tool = typeof eff.toolSurface === 'string' ? eff.toolSurface : '';
  const opts = (cur: string, except: string): Array<[string, string]> => {
    const l = all.filter((s) => s.id !== except).map((s): [string, string] => [s.id, s.name]);
    return cur && !l.some(([id]) => id === cur) ? [[cur, cur], ...l] : l;
  };
  const planePick = planeBaseChoices(p.doc, String(eff.id ?? ''), eff.plane);
  return (
    <Section id="trim" title={t('opt.section.trim')}>
      <Select name="surface" label={t('opt.trim.surface')} value={target} options={opts(target, tool)} onChange={(v) => change({ surface: v })} />
      <Select name="toolSurface" label={t('opt.trim.tool')} value={tool} options={[['', t('opt.trim.toolPlane')], ...opts(tool, target)]} onChange={(v) => change(v ? { toolSurface: v, plane: null } : { toolSurface: null, plane: planeBasePatch(planePick[0]?.[0] ?? 'std:top').base })} />
      {!tool ? <Select name="plane" label={t('opt.trim.plane')} value={planeBaseValue(eff.plane)} options={planePick} onChange={(v) => change({ plane: planeBasePatch(v).base })} /> : null}
      <Check name="flip" label={t('opt.trim.flip')} value={eff.flip} onChange={(v) => change({ flip: v })} />
      <Check name="mutual" label={t('opt.trim.mutual')} value={eff.mutual} onChange={(v) => change({ mutual: v })} />
    </Section>
  );
}

/** The Base plane of a reference plane, as a selector: Front / Top / Right, an earlier Plane feature, or the planar face it hangs on.
 *  When holding a `frozenFrame`, offers to reattach (clearing `frozenFrame`) or convert to an independent fixed frame. */
function PlaneOptions(p: { eff: Wire; change: Change; doc: PartDoc | null }): JSX.Element {
  const choices = planeBaseChoices(p.doc, String(p.eff.id ?? ''), p.eff.base);
  const frozen = isValidFrame(p.eff.frozenFrame) && p.eff.mode !== 'frame' ? p.eff.frozenFrame : null;
  const need = planeNeeds(p.eff.mode), selfId = String(p.eff.id ?? '');
  const axisVal = planeAxisValue(p.eff.axis);
  const base2Set = !!(p.eff.base2 as { kind?: string; id?: string } | null | undefined)?.id;   // a Midplane with no second plane says so, it does not show Front
  return (
    <Section id="planeBase" title={t('opt.plane.base')}>
      <Select name="base" label={t('opt.plane.base')} value={planeBaseValue(p.eff.base)} options={choices} onChange={(v) => p.change({ ...planeBasePatch(v), ...(frozen ? { frozenFrame: null } : {}) })} />
      {need.axis ? <Select name="axis" label={t('opt.plane.axis')} value={axisVal} options={axisVal ? planeAxisChoices(p.doc, selfId, p.eff.axis) : [['', t('opt.plane.axis.none')], ...planeAxisChoices(p.doc, selfId, p.eff.axis)]} onChange={(v) => p.change(planeAxisPatch(v))} /> : null}
      {need.angle ? <Num name="angle" label={t('opt.plane.angle')} value={p.eff.angle ?? ''} unit="°" onChange={(v) => p.change({ angle: v })} /> : null}
      {need.base2 ? <Select name="base2" label={t('opt.plane.base2')} value={base2Set ? planeBaseValue(p.eff.base2) : ''} options={base2Set ? planeBaseChoices(p.doc, selfId, p.eff.base2) : [['', t('opt.plane.base2.none')], ...planeBaseChoices(p.doc, selfId, p.eff.base2)]} onChange={(v) => p.change({ base2: v ? planeBasePatch(v).base : null })} /> : null}
      {need.base2 && !base2Set ? <div class="fedit-fld-note warn" role="status" data-testid="plane-base2-missing">{t('opt.plane.base2.missing')} {t('opt.plane.base2.pick')}</div> : null}
      {need.offset ? <Num name="offset" label={t('opt.plane.offset')} value={p.eff.offset ?? 0} unit="mm" onChange={(v) => p.change({ offset: v })} /> : null}
      {need.flip ? <Check name="flip" label={t('opt.plane.flip')} value={p.eff.flip} onChange={(v) => p.change({ flip: v ? true : null })} /> : null}
      {frozen ? (
        <>
          <div class="fedit-note fedit-warn" role="status" data-note="detached">{t('opt.plane.detachedNote')}</div>
          <button type="button" class="fedit-pick" data-act="make-independent" onClick={() => p.change(makeIndependentPlanePatch(frozen))}>{t('opt.plane.makeIndependent')}</button>
        </>
      ) : null}
    </Section>
  );
}

/** Reattach control shown for a sketch currently holding a `frozenFrame`. */
function SketchReattachOptions(p: { eff: Wire; change: Change; doc: PartDoc | null }): JSX.Element {
  const choices = planeBaseChoices(p.doc, String(p.eff.id ?? ''), p.eff.plane);
  return (
    <Section id="sketchPlane" title={t('opt.sketch.plane')}>
      <div class="fedit-note fedit-warn" role="status" data-note="detached">{t('opt.sketch.detachedNote')}</div>
      <Select name="plane" label={t('opt.sketch.plane')} value={planeBaseValue(p.eff.plane)} options={choices} onChange={(v) => {
        const next = planeBasePatch(v).base;
        p.change({ plane: next, frozenFrame: null });
      }} />
    </Section>
  );
}

/** Mate Connector options: anchor (plane/connector selector + face pick), local offset, Z flip, Z rotation (0/90/180/270 presets or custom angle), and Reattach when holding a frozenFrame. */
function ConnectorOptions(p: { eff: Wire; change: Change; doc: PartDoc | null } & PickArgs): JSX.Element {
  const { eff, change, doc } = p;
  const choices = connectorAnchorChoices(doc, String(eff.id ?? ''), eff.anchor);
  const anchorVal = connectorAnchorValue(eff.anchor);
  const frozen = isValidFrame(eff.frozenFrame) && anchorVal !== 'frame' ? eff.frozenFrame : null;
  const picking = p.pickingPath === 'anchor';
  const off = connectorOffsetOf(eff);
  const rz = connectorRotateZOf(eff);
  return (
    <>
      <Section id="connectorAnchor" title={t('opt.connector.anchor')}>
        <label class={'fedit-fld ref' + (picking ? ' picking' : '')} data-path="anchor">
          <span class="fedit-fld-label">{t('opt.connector.anchor')}</span>
          <span class="fedit-ref">
            <select value={anchorVal} onChange={(e) => {
              const patch = connectorAnchorPatch((e.currentTarget as HTMLSelectElement).value);
              if (patch) change({ ...patch, ...(frozen ? { frozenFrame: null } : {}) });
            }}>
              {choices.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            {p.onPick ? <button type="button" class={'fedit-pick' + (picking ? ' on' : '')} aria-pressed={picking} onClick={() => p.onPick!('anchor')}>{picking ? t('ui.editor.pickDone') : t('ui.editor.pick', undefined, 'Pick')}</button> : null}
          </span>
        </label>
        {frozen ? (
          <>
            <div class="fedit-note fedit-warn" role="status" data-note="detached">{t('opt.connector.detachedNote')}</div>
            <button type="button" class="fedit-pick" data-act="make-independent" onClick={() => change(makeIndependentConnectorPatch(frozen))}>{t('opt.plane.makeIndependent')}</button>
          </>
        ) : null}
      </Section>
      <Section id="connectorTransform" title={t('opt.connector.transform')}>
        {([0, 1, 2] as const).map((i) => (
          <Num key={i} name={`offset.${i}`} label={t('opt.connector.offsetAxis', { axis: ['X', 'Y', 'Z'][i] })} value={off[i]} unit="mm" onChange={(v) => change(patchConnectorOffset(eff, i, v))} />
        ))}
        <Check name="flip" label={t('opt.connector.flip')} value={eff.flip} onChange={(v) => change({ flip: v ? true : null })} />
        <Num name="rotateZ" label={t('opt.connector.rotateZ')} value={rz} unit="°" onChange={(v) => change(patchConnectorRotateZ(v))} />
        <div class="fedit-seg" role="group" aria-label={t('opt.connector.rotateZ')}>
          {CONNECTOR_ROTATE_PRESETS.map((deg) => (
            <button key={deg} type="button" class={'fedit-seg-btn' + (Number(rz) === deg ? ' on' : '')} aria-pressed={Number(rz) === deg} data-rotate-z={deg} onClick={() => change(patchConnectorRotateZ(deg))}>{deg}°</button>
          ))}
        </div>
      </Section>
    </>
  );
}

// ---- curves: project curve, edit curve, freeform ----

/** A list of face names: shown as text, set with Pick (the viewport selection fills it and keeps following it until Done). */
function FacesField(p: { eff: Wire; label: string; pickingPath?: string | null; onPick?(path: string): void }): JSX.Element {
  const picking = p.pickingPath === 'faces';
  return (
    <label class={'fedit-fld ref' + (picking ? ' picking' : '')} data-path="faces">
      <span class="fedit-fld-label">{p.label}</span>
      <span class="fedit-ref">
        <input type="text" value={faceList(p.eff).join(', ')} readonly />
        {p.onPick ? <button type="button" class={'fedit-pick' + (picking ? ' on' : '')} aria-pressed={picking} onClick={() => p.onPick!('faces')}>{picking ? t('ui.editor.pickDone') : t('ui.editor.pickSelection')}</button> : null}
      </span>
    </label>
  );
}

function ProjectCurveOptions(p: { eff: Wire; change: Change; doc: PartDoc | null } & PickArgs): JSX.Element {
  const { eff, change } = p;
  const cur = sourceValue(eff);
  const choices = sourceChoices(p.doc, String(eff.id ?? ''), eff);
  // the Wrap method wraps the sketch round one face: Keep exact (the kernel answers invalidValue) and the projection Direction (ignored) do not apply
  const wrapping = eff.method === 'wrap';
  const exact = !wrapping && proceduralOn(eff);
  const along = projectAlongOf(eff);
  // keep exact takes several curves in chain order (`curves`, like Offset curve and Composite curve); the spline projection one sketch or curve
  return (
    <>
    {exact ? <ChainInput eff={eff} change={change} doc={p.doc} id="projectCurveCurves" /> : null}
    <Section id="projectCurve" title={t('opt.section.projectCurve')}>
      {exact ? null : <Select name="source" label={t('opt.projectCurve.source')} value={cur} options={cur ? choices : [['', t('opt.none')], ...choices]} onChange={(v) => { if (v) change(sourcePatch(v)); }} />}
      <FacesField eff={eff} label={t('opt.projectCurve.faces')} pickingPath={p.pickingPath} onPick={p.onPick} />
      {faceList(eff).length || exact ? null : <div class="fedit-hint-line" data-note="allFaces">{t('opt.projectCurve.allFaces')}</div>}
      {wrapping ? null : <Check name="procedural" label={t('opt.projectCurve.procedural')} value={exact} onChange={(v) => change(proceduralPatch(v))} />}
      {proceduralNeedsOneFace(eff) ? <div class="fedit-note fedit-warn" role="alert" data-note="oneFace">{t('opt.projectCurve.oneFace')}</div> : null}
      {exact ? (
        <>
          <Select name="along" label={t('opt.projectCurve.along')} value={along} options={PROJECT_ALONG.map((a): [string, string] => [a, t('opt.projectCurve.along.' + a)])} onChange={(v) => change(patchAlong(eff, v as (typeof PROJECT_ALONG)[number]))} />
          {along === 'vector' && isVec3(eff.along) ? (['x', 'y', 'z'] as const).map((k, i) => <Num key={k} name={`along.${i}`} label={t('opt.projectCurve.along.' + k)} value={(eff.along as number[])[i]} unit="" plain onChange={(v) => change(alongPatch(eff, i, Number(v)))} />) : null}
          <Num name="gapTolerance" label={t('opt.curve.gapTolerance')} value={eff.gapTolerance ?? 1e-5} unit="mm" plain onChange={(v) => change({ gapTolerance: v })} />
          <Num name="tolerance" label={t('opt.projectCurve.tolerance')} value={eff.tolerance ?? 0.001} unit="mm" plain onChange={(v) => change({ tolerance: v })} />
          <div class="fedit-hint-line" data-note="procedural">{t('opt.projectCurve.proceduralNote')}</div>
        </>
      ) : (
        <>
          {wrapping ? null : <Select name="direction" label={t('opt.projectCurve.direction')} value={directionOf(eff)} options={PROJECT_DIRECTIONS.map((d): [string, string] => [d, t('opt.projectCurve.direction.' + d)])} onChange={(v) => change({ direction: v === 'both' ? null : v })} />}
          <Num name="degree" label={t('opt.curve.degree')} value={eff.degree ?? 3} unit="" plain onChange={(v) => change({ degree: v })} />
          {degreeOutOfRange(eff.degree) ? <div class="fedit-note fedit-warn" role="alert" data-note="degree">{t('opt.curve.degreeRange', { min: String(DEGREE_RANGE.min), max: String(DEGREE_RANGE.max) })}</div> : null}
          <Num name="tolerance" label={t('opt.projectCurve.tolerance')} value={eff.tolerance ?? 0.001} unit="mm" plain onChange={(v) => change({ tolerance: v })} />
          <div class="fedit-hint-line">{t('opt.projectCurve.note')}</div>
        </>
      )}
    </Section>
    </>
  );
}

/** One curve of an Edit curve: a sketch curve (sketch and entity lists), an edge or an earlier curve (shown in words); with a remove button. */
function CurveRow(p: { i: number; refs: Wire[]; doc: PartDoc | null; change: Change }): JSX.Element {
  const { i, refs, doc } = p;
  const r = refs[i];
  const sketches = sketchInfos(doc).filter((s) => curveEntities(doc, s.id).length > 0);
  const set = (next: Wire[]) => p.change(curvesPatch(next));
  return (
    <div class="fedit-order-row" data-index={i}>
      <span class="fedit-order-n">{i + 1}</span>
      {r.kind === 'sketchCurve' ? (
        <>
          <SketchSelect name={`curves.${i}`} value={String(r.sketch)} list={sketches} onChange={(v) => set(retargetSketchCurve(doc, refs, i, { sketch: v }))} />
          <select data-path={`curves.${i}.entity`} value={String(r.entity)} onChange={(e) => set(retargetSketchCurve(doc, refs, i, { entity: (e.currentTarget as HTMLSelectElement).value }))}>
            {(() => { const ids = curveEntities(doc, String(r.sketch)); return (ids.includes(String(r.entity)) ? ids : [String(r.entity), ...ids]).map((id) => <option key={id} value={id}>{id}</option>); })()}
          </select>
        </>
      ) : <span class="fedit-ref-text" data-path={`curves.${i}`}>{curveRefLabel(doc, r)}</span>}
      <button type="button" class="fedit-mini" data-act="remove" title={t('opt.order.remove')} aria-label={t('opt.order.remove')} onClick={() => set(refs.filter((_, k) => k !== i))}>×</button>
    </div>
  );
}

function EditCurveOptions(p: { eff: Wire; change: Change; doc: PartDoc | null }): JSX.Element {
  const { eff, change, doc } = p;
  const refs = curveRefs(eff);
  const method = methodOf(eff);
  const list = curveEntries(eff);
  const free = addableCurves(doc, String(eff.id ?? ''), refs);
  const setEntries = (next: Wire[]) => change(entriesPatch(next));
  return (
    <>
      <Section id="editCurveCurves" title={t('opt.editCurve.curves')}>
        <div class="fedit-order" data-path="curves">
          <div class="fedit-fld-label">{t('opt.editCurve.curvesNote')}</div>
          {refs.map((_, i) => <CurveRow key={i} i={i} refs={refs} doc={doc} change={change} />)}
          <button type="button" class="fedit-pick" data-act="add" disabled={!free.length} onClick={() => free.length && change(curvesPatch([...refs, free[0]]))}>{t('opt.editCurve.addCurve')}</button>
        </div>
      </Section>
      <Section id="editCurveFit" title={t('opt.editCurve.fit')}>
        <Select name="method" label={t('opt.editCurve.method')} value={method} options={EDIT_METHODS.map((m): [string, string] => [m, t('opt.editCurve.method.' + m)])} onChange={(v) => change(patchMethod(eff, v as 'count' | 'tolerance'))} />
        <Num name="degree" label={t('opt.curve.degree')} value={eff.degree ?? 5} unit="" plain onChange={(v) => change({ degree: v })} />
        {degreeOutOfRange(eff.degree) ? <div class="fedit-note fedit-warn" role="alert" data-note="degree">{t('opt.curve.degreeRange', { min: String(DEGREE_RANGE.min), max: String(DEGREE_RANGE.max) })}</div> : null}
        {method === 'count'
          ? <Num name="count" label={t('opt.editCurve.count')} value={eff.count ?? degreeOf(eff) + 1} unit="" plain onChange={(v) => change({ count: v })} />
          : <Num name="tolerance" label={t('opt.editCurve.tolerance')} value={eff.tolerance ?? 0.01} unit="mm" plain onChange={(v) => change({ tolerance: v })} />}
        <Check name="keepEnds" label={t('opt.editCurve.keepEnds')} value={keepEndsOn(eff)} onChange={(v) => change(keepEndsPatch(v))} />
        <Check name="keepTangents" label={t('opt.editCurve.keepTangents')} value={eff.keepTangents} onChange={(v) => change({ keepTangents: v ? true : null })} />
        <Check name="keepCorners" label={t('opt.editCurve.keepCorners')} value={eff.keepCorners} onChange={(v) => change({ keepCorners: v ? true : null })} />
        <Check name="planar" label={t('opt.editCurve.planar')} value={planarOn(eff)} onChange={(v) => change(planarPatch(eff, v))} />
        {planarOn(eff) ? <Select name="plane" label={t('opt.editCurve.plane')} value={planeValue(eff.plane)} options={planeChoices(doc, String(eff.id ?? ''), eff.plane)} onChange={(v) => change({ plane: planeRef(v) })} /> : null}
      </Section>
      <Section id="editCurveEdits" title={t('opt.editCurve.edits')}>
        <div class="fedit-order" data-path="entries">
          <div class="fedit-fld-label">{t('opt.editCurve.editsNote')}</div>
          {list.map((e, i) => (
            <div class="fedit-edit" key={i} data-index={i}>
              <div class="fedit-order-row">
                <span class="fedit-order-n">{i + 1}</span>
                <Num name={`entries.${i}.cv`} label={t('opt.editCurve.cv')} value={e.cv} unit="" plain onChange={(v) => setEntries(patchEntry(list, i, { cv: Number(v) }))} />
                <button type="button" class="fedit-mini" data-act="remove" title={t('opt.order.remove')} aria-label={t('opt.order.remove')} onClick={() => setEntries(list.filter((_, k) => k !== i))}>×</button>
              </div>
              <Select name={`entries.${i}.frame`} label={t('opt.editCurve.frame')} value={entryFrameOf(e)} options={[['world', t('opt.editCurve.frame.world')], ['curve', t('opt.editCurve.frame.curve')]]} onChange={(v) => setEntries(patchEntry(list, i, { frame: v === 'curve' ? 'curve' : null }))} />
              {(['dx', 'dy', 'dz'] as const).map((k) => <Num key={k} name={`entries.${i}.${k}`} label={t('opt.editCurve.' + k)} value={e[k] ?? 0} unit="mm" onChange={(v) => setEntries(patchEntry(list, i, { [k]: v }))} />)}
              <Num name={`entries.${i}.weight`} label={t('opt.editCurve.weight')} value={e.weight ?? 1} unit="" plain onChange={(v) => setEntries(patchEntry(list, i, { weight: Number(v) === 1 ? null : v }))} />
              <Check name={`entries.${i}.disabled`} label={t('opt.editCurve.disabled')} value={e.disabled} onChange={(v) => setEntries(patchEntry(list, i, { disabled: v ? true : null }))} />
            </div>
          ))}
          <button type="button" class="fedit-pick" data-act="add-edit" onClick={() => setEntries([...list, newEntry(list)])}>{t('opt.editCurve.addEdit')}</button>
        </div>
      </Section>
    </>
  );
}

/** The curves an Offset curve or Composite curve takes: a sketch or a curve feature, or (when curves are listed) those curves in the order listed. */
function ChainInput(p: { eff: Wire; change: Change; doc: PartDoc | null; id: string }): JSX.Element {
  const { eff, change, doc } = p;
  const refs = curveRefs(eff);
  const listed = hasCurveList(eff);
  const cur = sourceValue(eff);
  const choices = sourceChoices(doc, String(eff.id ?? ''), eff, true);
  const free = addableCurves(doc, String(eff.id ?? ''), refs);
  return (
    <Section id={p.id} title={t('opt.chain.curves')}>
      {listed ? null : <Select name="source" label={t('opt.chain.source')} value={cur} options={cur ? choices : [['', t('opt.none')], ...choices]} onChange={(v) => { if (v) change(sourcePatch(v)); }} />}
      <div class="fedit-order" data-path="curves">
        <div class="fedit-fld-label">{t(listed ? 'opt.chain.listNote' : 'opt.chain.sourceNote')}</div>
        {refs.map((_, i) => <CurveRow key={i} i={i} refs={refs} doc={doc} change={change} />)}
        <button type="button" class="fedit-pick" data-act="add" disabled={!free.length} onClick={() => free.length && change(curvesPatch([...refs, free[0]]))}>{t('opt.editCurve.addCurve')}</button>
      </div>
    </Section>
  );
}

function BoundarySurfaceOptions(p: { eff: Wire; change: Change; doc: PartDoc | null; actions?: ThinActions } & PickArgs): JSX.Element {
  const { eff, change, doc } = p;
  const readout = boundaryReadout(p.actions?.marker?.(String(eff.id ?? '')));
  const refs = boundaryRefs(eff);
  const sketches = sketchInfos(doc).filter((s) => curveEntities(doc, s.id).length > 0);
  const set = (next: Wire[]) => change(boundariesPatch(next));
  const num = (key: 'tolerance' | 'gapTolerance' | 'angleTolerance', unit: string) =>
    <Num name={key} label={key === 'tolerance' ? t('opt.boundary.tolerance') : key === 'gapTolerance' ? t('opt.boundary.gapTolerance') : t('opt.boundary.angleTolerance')} value={eff[key] ?? BOUNDARY_DEFAULTS[key]} unit={unit} plain onChange={(v) => change({ [key]: v })} />;
  return (
    <>
      <Section id="boundaryCurves" title={t('opt.section.boundaryCurves')}>
        <div class="fedit-order" data-path="boundaries">
          <div class="fedit-fld-label">{t('opt.boundary.note')}</div><SideTags refs={refs} view={p.actions?.view} />
          {refs.map((r, i) => (
            <Fragment key={i}>
            <div class="fedit-order-row" data-index={i}>
              <span class="fedit-order-n">{i + 1}</span>
              {r.kind === 'sketchCurve' ? (
                <>
                  <SketchSelect name={`boundaries.${i}`} value={String(r.sketch)} list={sketches} onChange={(v) => set(retargetSketchCurve(doc, refs, i, { sketch: v }))} />
                  <select data-path={`boundaries.${i}.entity`} value={String(r.entity)} onChange={(e) => set(retargetSketchCurve(doc, refs, i, { entity: (e.currentTarget as HTMLSelectElement).value }))}>
                    {(() => { const ids = curveEntities(doc, String(r.sketch)); return (ids.includes(String(r.entity)) ? ids : [String(r.entity), ...ids]).map((id) => <option key={id} value={id}>{id}</option>); })()}
                  </select>
                </>
              ) : <SideName doc={doc} r={r} i={i} />}
              {p.onPick ? <button type="button" class={'fedit-pick' + (p.pickingPath === `boundaries.${i}` ? ' on' : '')} data-act={`replace-${i}`} aria-pressed={p.pickingPath === `boundaries.${i}`} title={t('opt.boundary.replaceNote')} onClick={() => p.onPick!(`boundaries.${i}`)}>{p.pickingPath === `boundaries.${i}` ? t('ui.editor.pickDone') : t('ui.editor.pick', undefined, 'Pick')}</button> : null}
            </div>
            <div class="fedit-order-row" data-index={i} data-sub="continuity">
              <span class="fedit-order-n" />
              <select data-path={`continuity.${i}`} title={t('opt.boundary.continuity')} value={boundaryContinuityOf(eff, i)} onChange={(e) => change(boundaryContinuityPatch(eff, i, (e.currentTarget as HTMLSelectElement).value as 'G0' | 'G1'))}>
                {BOUNDARY_CONTINUITIES.map((c) => <option key={c} value={c}>{t(c === 'G0' ? 'opt.boundary.G0' : 'opt.boundary.G1')}</option>)}
              </select>
            </div>
            {boundaryContinuityOf(eff, i) === 'G1' ? <Num name={`magnitude.${i}`} label={t('opt.boundary.magnitude')} value={magnitudeOf(eff, i)} unit="" plain onChange={(v) => change(magnitudePatch(eff, i, v as number | string))} /> : null}
            {boundaryContinuityOf(eff, i) === 'G1' && !boundaryOwnFace(eff, i) ? (
              <div class="fedit-order-row" data-index={i} data-sub="neighbour">
                <span class="fedit-order-n" /><input type="text" data-path={`neighbours.${i}`} placeholder={t('opt.boundary.neighbour')} title={t('opt.boundary.neighbourNote')} value={neighbourOf(eff, i)} onChange={(e) => change(neighbourPatch(eff, i, (e.currentTarget as HTMLInputElement).value))} />
              </div>
            ) : null}
            {readout && boundaryContinuityOf(eff, i) === 'G1' && readout.angles[i] !== null ? <div class="fedit-hint-line fedit-readout" data-readout={`angle.${i}`}>{t('opt.boundary.angle', { deg: readoutNumber(readout.angles[i]!) })}</div> : null}
            </Fragment>
          ))}
        </div>
        {boundaryWrongCount(eff) ? <div class="fedit-note fedit-warn" role="alert" data-note="count">{t('opt.boundary.count', { count: String(refs.length) })}</div> : null}
        {refs.some((_, i) => boundaryNeedsFace(eff, i)) ? <div class="fedit-note fedit-warn" role="alert" data-note="needFace">{t('opt.boundary.needFace')}</div> : null}
      </Section>
      {readout && readout.deviation !== null ? (
        <Section id="boundaryResult" title={t('opt.section.boundaryResult')}>
          <div class="fedit-hint-line" data-readout="deviation">{t('opt.boundary.deviation', { mm: readoutNumber(readout.deviation) })}</div>
        </Section>
      ) : null}
      <Section id="boundaryTol" title={t('opt.section.boundaryTol')}>
        {num('tolerance', 'mm')}
        {num('gapTolerance', 'mm')}
        {num('angleTolerance', '°')}
      </Section>
    </>
  );
}

function OffsetCurveOptions(p: { eff: Wire; change: Change; doc: PartDoc | null } & PickArgs): JSX.Element {
  const { eff, change, doc } = p;
  const mode = offsetInOf(eff);
  const picking = p.pickingPath === 'face';
  return (
    <>
      <ChainInput eff={eff} change={change} doc={doc} id="offsetCurveCurves" />
      <Section id="offsetCurve" title={t('opt.section.offsetCurve')}>
        <Num name="distance" label={t('opt.offsetCurve.distance')} value={eff.distance} unit="mm" onChange={(v) => change({ distance: v })} />
        {distanceIsZero(eff.distance) ? <div class="fedit-note fedit-warn" role="alert" data-note="distance">{t('opt.offsetCurve.distanceZero')}</div> : null}
        <Select name="offsetIn" label={t('opt.offsetCurve.in')} value={mode} options={OFFSET_IN.map((m): [string, string] => [m, t('opt.offsetCurve.in.' + m)])} onChange={(v) => change(patchOffsetIn(eff, v as (typeof OFFSET_IN)[number]))} />
        {mode === 'plane' ? <Select name="plane" label={t('opt.offsetCurve.plane')} value={planeValue(eff.plane)} options={planeChoices(doc, String(eff.id ?? ''), eff.plane)} onChange={(v) => change({ plane: planeRef(v) })} /> : null}
        {mode === 'normal' && isVec3(eff.normal) ? (['x', 'y', 'z'] as const).map((k, i) => <Num key={k} name={`normal.${i}`} label={t('opt.offsetCurve.normal.' + k)} value={(eff.normal as number[])[i]} unit="" plain onChange={(v) => change(normalPatch(eff, i, Number(v)))} />) : null}
        {mode === 'face' ? (
          <label class={'fedit-fld ref' + (picking ? ' picking' : '')} data-path="face">
            <span class="fedit-fld-label">{t('opt.offsetCurve.face')}</span>
            <span class="fedit-ref">
              <input type="text" value={typeof eff.face === 'string' ? eff.face : ''} readonly />
              {p.onPick ? <button type="button" class={'fedit-pick' + (picking ? ' on' : '')} aria-pressed={picking} onClick={() => p.onPick!('face')}>{picking ? t('ui.editor.pickDone') : t('ui.editor.pickSelection')}</button> : null}
            </span>
          </label>
        ) : null}
        {offsetNeedsFace(eff) ? <div class="fedit-note fedit-warn" role="alert" data-note="needFace">{t('opt.offsetCurve.needFace')}</div> : null}
        <Num name="tolerance" label={t('opt.curve.splineTolerance')} value={eff.tolerance ?? 0.001} unit="mm" plain onChange={(v) => change({ tolerance: v })} />
        <Num name="gapTolerance" label={t('opt.curve.gapTolerance')} value={eff.gapTolerance ?? 1e-5} unit="mm" plain onChange={(v) => change({ gapTolerance: v })} />
        <div class="fedit-hint-line">{t('opt.offsetCurve.note')}</div>
      </Section>
    </>
  );
}

function CompositeCurveOptions(p: { eff: Wire; change: Change; doc: PartDoc | null }): JSX.Element {
  const { eff, change, doc } = p;
  return (
    <>
      <ChainInput eff={eff} change={change} doc={doc} id="compositeCurveCurves" />
      <Section id="compositeCurve" title={t('opt.section.compositeCurve')}>
        <Num name="gapTolerance" label={t('opt.curve.gapTolerance')} value={eff.gapTolerance ?? 1e-5} unit="mm" plain onChange={(v) => change({ gapTolerance: v })} />
        <Num name="tolerance" label={t('opt.curve.splineTolerance')} value={eff.tolerance ?? 0.001} unit="mm" plain onChange={(v) => change({ tolerance: v })} />
        <Check name="bridge" label={t('opt.compositeCurve.bridge')} value={eff.bridge === true} onChange={(v) => change({ bridge: v ? true : null })} />
        <div class="fedit-hint-line">{t('opt.compositeCurve.bridgeNote')}</div>
        <div class="fedit-hint-line">{t('opt.compositeCurve.note')}</div>
      </Section>
    </>
  );
}

/** A profile or a path of a Sweep surface: a sketch or a curve feature picked from a list; curve references written by a script (edges, curves of a sketch) are shown as they are, with a way back to a plain choice. */
function CurveInputField(p: { name: 'profile' | 'path'; label: string; eff: Wire; change: Change; doc: PartDoc | null }): JSX.Element {
  const { name, eff, change, doc } = p;
  const v = eff[name];
  const choices = inputChoices(doc, String(eff.id ?? ''), v, name);
  return (
    <>
      {inputIsCustom(v) ? (
        <div class="fedit-fld ref" data-path={name}>
          <span class="fedit-fld-label">{p.label}</span>
          <span class="fedit-ref">
            <span class="fedit-ref-text" data-custom={name}>{inputSummary(doc, v)}</span>
            <button type="button" class="fedit-mini" data-act="clear" title={t('opt.order.remove')} aria-label={t('opt.order.remove')} onClick={() => change({ [name]: null })}>×</button>
          </span>
        </div>
      ) : <Select name={name} label={p.label} value={inputId(v)} options={inputId(v) ? choices : [['', t('opt.none')], ...choices]} onChange={(id) => { if (id) change({ [name]: id }); }} />}
      {inputMissing(v) ? <div class="fedit-note fedit-warn" role="alert" data-note={name + 'Missing'}>{t('opt.sweepSurface.' + name + 'Missing')}</div> : null}
    </>
  );
}

function SweepSurfaceOptions(p: { eff: Wire; change: Change; doc: PartDoc | null }): JSX.Element {
  const { eff, change, doc } = p;
  const frame = sweepFrameOf(eff);
  const up = upChoiceOf(eff);
  const tol = toleranceInvalid(eff.tolerance) || toleranceInvalid(eff.gapTolerance);
  return (
    <>
      <Section id="sweepSurfaceInputs" title={t('opt.section.sweepSurfaceInputs')}>
        <CurveInputField name="profile" label={t('opt.sweepSurface.profile')} eff={eff} change={change} doc={doc} />
        <CurveInputField name="path" label={t('opt.sweepSurface.path')} eff={eff} change={change} doc={doc} />
        {sameInput(eff) ? <div class="fedit-note fedit-warn" role="alert" data-note="same">{t('opt.sweepSurface.same')}</div> : null}
        <div class="fedit-hint-line">{t('opt.sweepSurface.inputNote')}</div>
      </Section>
      <Section id="sweepSurface" title={t('opt.section.sweepSurface')}>
        <Select name="frame" label={t('opt.sweepSurface.frame')} value={frame} options={SWEEP_FRAMES.map((f): [string, string] => [f, t('opt.sweepSurface.frame.' + f)])} onChange={(v) => change(sweepFramePatch(v === 'translate' ? 'translate' : 'tangent'))} />
        {frame === 'tangent' ? (
          <>
            <Select name="upChoice" label={t('opt.sweepSurface.up')} value={up} options={UP_CHOICES.map((u): [string, string] => [u, t('opt.sweepSurface.up.' + (u.startsWith('-') ? 'neg' + u.slice(1) : u))])} onChange={(v) => change(upPatch(eff, v as (typeof UP_CHOICES)[number]))} />
            {up === 'vector' && Array.isArray(eff.up) ? (['x', 'y', 'z'] as const).map((k, i) => <Num key={k} name={`up.${i}`} label={t('opt.sweepSurface.up.' + k)} value={(eff.up as number[])[i]} unit="" plain onChange={(v) => change(upComponentPatch(eff, i, Number(v)))} />) : null}
            {upIsZero(eff) ? <div class="fedit-note fedit-warn" role="alert" data-note="upZero">{t('opt.sweepSurface.upZero')}</div> : null}
            <div class="fedit-hint-line" data-note="upNote">{t('opt.sweepSurface.upNote')}</div>
          </>
        ) : <div class="fedit-hint-line" data-note="translateNote">{t('opt.sweepSurface.translateNote')}</div>}
        {capsOffered(doc, eff) ? <Check name="caps" label={t('opt.sweepSurface.caps')} value={eff.caps === true} onChange={(v) => change(capsPatch(v))} /> : null}
        {eff.caps === true ? <div class="fedit-hint-line" data-note="capsNote">{t('opt.sweepSurface.capsNote')}</div> : null}
        {tol ? <div class="fedit-note fedit-warn" role="alert" data-note="tolerance">{t('opt.sweepSurface.toleranceInvalid')}</div> : null}
      </Section>
      <Section id="sweepSurfaceAdvanced" title={t('opt.section.advanced')} defaultClosed>
        <Num name="tolerance" label={t('opt.curve.splineTolerance')} value={eff.tolerance ?? 0.001} unit="mm" plain onChange={(v) => change({ tolerance: v })} />
        <Num name="gapTolerance" label={t('opt.curve.gapTolerance')} value={eff.gapTolerance ?? 1e-5} unit="mm" plain onChange={(v) => change({ gapTolerance: v })} />
      </Section>
    </>
  );
}

/** The face with the ball on one side of it: the line is the face, the arrow its outward normal. */
function SideGlyph(p: { side: number | null }): JSX.Element {
  const y = p.side === 1 ? 6 : 17;
  return (
    <svg class="fedit-side-glyph" viewBox="0 0 28 24" width="28" height="24" aria-hidden="true" data-side={String(p.side)}>
      <path d="M3 12h22" fill="none" stroke="currentColor" stroke-width="1.6" />
      <path d="M6 12V6M4.5 7.5 6 6l1.5 1.5" fill="none" stroke="currentColor" stroke-opacity=".6" stroke-width="1.2" />
      {p.side === null ? null : <circle cx="17" cy={y} r="4" fill="currentColor" fill-opacity=".3" stroke="currentColor" stroke-width="1.2" />}
    </svg>
  );
}

/** The side a face's ball lies on, in words: written by the user (`own`), or the kernel's own choice (toward the other face). */
function sideText(own: boolean, side: number | null): string {
  if (own) return side === 1 ? t('opt.blendSurface.side.out') : t('opt.blendSurface.side.in');
  if (side === null) return t('opt.blendSurface.side.auto');
  return side === 1 ? t('opt.blendSurface.side.auto.out') : t('opt.blendSurface.side.auto.in');
}

function BlendSurfaceOptions(p: { eff: Wire; change: Change; actions?: ThinActions } & PickArgs): JSX.Element {
  const { eff, change } = p;
  const faces = faceList(eff);
  const built = p.actions?.blendSides?.(String(eff.id ?? '')) ?? null;
  const force = sidesInForce(eff, built);
  const own = sidesOf(eff);
  const span = spanOf(eff);
  const varies = radiusVaries(eff);
  // two points start from the span of the picked faces, and follow the faces when another pair is picked (the fields stay editable)
  const derived = () => (faces.length === 2 ? p.actions?.blendSpan?.(faces) ?? null : null);
  const facesKey = faces.join('|');
  const seenFaces = useRef(facesKey);
  useEffect(() => {
    if (seenFaces.current === facesKey) return;
    seenFaces.current = facesKey;
    const d = span === 'points' ? derived() : null;
    if (d) change({ from: d.from, to: d.to });
  }, [facesKey]);
  const vec = (key: 'from' | 'to' | 'at') => (['x', 'y', 'z'] as const).map((k, i) => <Num key={key + k} name={`${key}.${i}`} label={t(`opt.blendSurface.${key}.${k}`)} value={Array.isArray(eff[key]) ? (eff[key] as number[])[i] : 0} unit="mm" plain onChange={(v) => change(vecPatch(eff, key, i, Number(v)))} />);
  return (
    <>
      <Section id="blendSurfaceFaces" title={t('opt.section.blendSurfaceFaces')}>
        <FacesField eff={eff} label={t('opt.blendSurface.faces')} pickingPath={p.pickingPath} onPick={p.onPick} />
        {blendSameFace(eff) ? <div class="fedit-note fedit-warn" role="alert" data-note="sameFace">{t('opt.blendSurface.sameFace')}</div>
          : blendNeedsTwoFaces(eff) ? <div class="fedit-note fedit-warn" role="alert" data-note="twoFaces">{t('opt.blendSurface.twoFaces', { count: String(faces.length) })}</div> : null}
        <div class="fedit-hint-line">{t('opt.blendSurface.facesNote')}</div>
      </Section>
      <Section id="blendSurface" title={t('opt.section.blendSurface')}>
        <Num name="radius" label={t('opt.blendSurface.radius')} value={radiusStart(eff)} unit="mm" onChange={(v) => change(radiusStartPatch(eff, v))} />
        <Check name="vary" label={t('opt.blendSurface.vary')} value={varies} onChange={(v) => change(varyPatch(eff, v))} />
        {varies ? <Num name="radiusEnd" label={t('opt.blendSurface.radiusEnd')} value={radiusEnd(eff)} unit="mm" onChange={(v) => change(radiusEndPatch(eff, v))} /> : null}
        {toleranceInvalid(eff.tolerance) ? <div class="fedit-note fedit-warn" role="alert" data-note="tolerance">{t('opt.sweepSurface.toleranceInvalid')}</div> : null}
        {radiusInvalid(eff) ? <div class="fedit-note fedit-warn" role="alert" data-note="radius">{t('opt.blendSurface.radiusInvalid')}</div> : null}
        {varies ? <div class="fedit-hint-line" data-note="varyNote">{t('opt.blendSurface.varyNote')}</div> : null}
        <div class="fedit-order" data-path="sides">
          <div class="fedit-fld-label">{t('opt.blendSurface.sides')}</div>
          {[0, 1].map((i) => {
            const side = force ? force[i] : null;
            return (
              <div class="fedit-order-row" key={i} data-index={i} data-side={String(side)}>
                <span class="fedit-order-n">{i + 1}</span>
                <SideGlyph side={side} />
                <span class="fedit-ref-text" data-path={`sides.${i}`}>{faces[i] ? `${faces[i]}: ` : ''}{sideText(Boolean(own), side)}</span>
                <button type="button" class="fedit-pick" data-act="flip" onClick={() => change(flipSide(eff, i as 0 | 1, built))}>{t('opt.blendSurface.flip')}</button>
              </div>
            );
          })}
          {own ? <button type="button" class="fedit-pick" data-act="auto" onClick={() => change(autoSidesPatch())}>{t('opt.blendSurface.autoSides')}</button> : null}
          <div class="fedit-hint-line" data-note="sidesNote">{t('opt.blendSurface.sidesNote')}</div>
        </div>
      </Section>
      <Section id="blendSurfaceSpan" title={t('opt.section.blendSurfaceSpan')}>
        <Select name="span" label={t('opt.blendSurface.span')} value={span} options={SPANS.map((s): [string, string] => [s, t('opt.blendSurface.span.' + s)])} onChange={(v) => change(spanPatch(eff, v === 'points' ? 'points' : 'edge', v === 'points' ? derived() : null))} />
        {span === 'points' ? (
          <>
            {vec('from')}
            {vec('to')}
            {spanIsPoint(eff) ? <div class="fedit-note fedit-warn" role="alert" data-note="spanPoint">{t('opt.blendSurface.spanPoint')}</div> : null}
            <div class="fedit-hint-line" data-note="pointsNote">{t('opt.blendSurface.pointsNote')}</div>
          </>
        ) : (
          <>
            <Check name="nearOn" label={t('opt.blendSurface.near')} value={atOn(eff)} onChange={(v) => change(atPatch(eff, v))} />
            {atOn(eff) ? vec('at') : null}
            <div class="fedit-hint-line" data-note="edgeNote">{t('opt.blendSurface.edgeNote')}</div>
          </>
        )}
      </Section>
      <Section id="blendSurfaceAdvanced" title={t('opt.section.advanced')} defaultClosed>
        <Num name="tolerance" label={t('opt.curve.splineTolerance')} value={eff.tolerance ?? 0.001} unit="mm" plain onChange={(v) => change({ tolerance: v })} />
      </Section>
    </>
  );
}

function FreeformOptions(p: { eff: Wire; change: Change; doc: PartDoc | null } & PickArgs): JSX.Element {
  const { eff, change, doc } = p;
  const list = ffEdits(eff);
  const [nu, nv] = netSize(eff);
  const setEdits = (next: Wire[]) => change({ edits: next });
  const patch = (i: number, q: Wire) => setEdits(patchEntry(list, i, q));
  return (
    <>
      <Section id="freeformNet" title={t('opt.freeform.net')}>
        <FacesField eff={eff} label={t('opt.freeform.faces')} pickingPath={p.pickingPath} onPick={p.onPick} />
        <Num name="degreeU" label={t('opt.freeform.degreeU')} value={eff.degreeU ?? 3} unit="" plain onChange={(v) => change({ degreeU: v })} />
        <Num name="degreeV" label={t('opt.freeform.degreeV')} value={eff.degreeV ?? 3} unit="" plain onChange={(v) => change({ degreeV: v })} />
        <Num name="spansU" label={t('opt.freeform.spansU')} value={eff.spansU ?? 2} unit="" plain onChange={(v) => change({ spansU: v })} />
        <Num name="spansV" label={t('opt.freeform.spansV')} value={eff.spansV ?? 2} unit="" plain onChange={(v) => change({ spansV: v })} />
        <div class="fedit-hint-line" data-note="net">{t('opt.freeform.netNote', { nu: String(nu), nv: String(nv) })}</div>
        {editsNeedOneFace(eff) ? <div class="fedit-note fedit-warn" role="alert" data-note="oneFace">{t('opt.freeform.oneFace')}</div> : null}
      </Section>
      <Section id="freeformEdits" title={t('opt.freeform.edits')}>
        <div class="fedit-order" data-path="edits">
          <div class="fedit-fld-label">{t('opt.freeform.editsNote')}</div>
          {list.map((e, i) => {
            const frame = frameOf(e);
            const sym = planeValue(e.symmetric);
            return (
              <div class="fedit-edit" key={i} data-index={i}>
                <div class="fedit-order-row">
                  <span class="fedit-order-n">{i + 1}</span>
                  <label class="fedit-fld" data-path={`edits.${i}.points`}>
                    <span class="fedit-fld-label">{t('opt.freeform.points')}</span>
                    <input {...textAttrs} type="text" value={pointsText(e.points)} placeholder="2,2; 2,3" onChange={(ev) => { const pts = parsePoints((ev.currentTarget as HTMLInputElement).value); if (pts) patch(i, { points: pts }); }} />
                  </label>
                  <button type="button" class="fedit-mini" data-act="remove" title={t('opt.order.remove')} aria-label={t('opt.order.remove')} onClick={() => setEdits(list.filter((_, k) => k !== i))}>×</button>
                </div>
                {(['dx', 'dy', 'dz'] as const).map((k) => <Num key={k} name={`edits.${i}.${k}`} label={t('opt.editCurve.' + k)} value={e[k] ?? 0} unit="mm" onChange={(v) => patch(i, { [k]: v })} />)}
                <Select name={`edits.${i}.frame`} label={t('opt.freeform.frame')} value={frame} options={FREEFORM_FRAMES.map((f): [string, string] => [f, t('opt.freeform.frame.' + f)])} onChange={(v) => patch(i, patchFrame(e, v as 'world' | 'surface' | 'plane'))} />
                {frame === 'plane' ? <Select name={`edits.${i}.plane`} label={t('opt.freeform.plane')} value={planeValue(e.plane)} options={planeChoices(doc, String(eff.id ?? ''), e.plane)} onChange={(v) => patch(i, { plane: planeRef(v) })} /> : null}
                <Num name={`edits.${i}.proportional`} label={t('opt.freeform.proportional')} value={e.proportional ?? 0} unit="" plain onChange={(v) => patch(i, { proportional: Number(v) > 0 ? v : null })} />
                <Select name={`edits.${i}.symmetric`} label={t('opt.freeform.symmetric')} value={sym} options={[['', t('opt.none')], ...planeChoices(doc, String(eff.id ?? ''), e.symmetric)]} onChange={(v) => patch(i, { symmetric: v ? planeRef(v) : null })} />
                <Check name={`edits.${i}.disabled`} label={t('opt.editCurve.disabled')} value={e.disabled} onChange={(v) => patch(i, { disabled: v ? true : null })} />
              </div>
            );
          })}
          <button type="button" class="fedit-pick" data-act="add-edit" onClick={() => setEdits([...list, newEdit(eff)])}>{t('opt.freeform.addEdit')}</button>
        </div>
      </Section>
    </>
  );
}

/** The `options` prop of FeatureEditor: the form for the feature's type, or null (the generic fields stay). `doc` feeds the sketch and surface lists. */
/** The panel's memory controls: what the next feature of this type starts with is what was accepted last; this link goes back to the built-in defaults (Extrude also has the Remember depth box). */
export function MemoryFooter(p: { type: string }): JSX.Element {
  const [done, setDone] = useState(false);
  const [depth, setDepth] = useState(featureMemory.rememberDepth);
  return (
    <div class="fedit-memory" data-memory={p.type}>
      {p.type === 'extrude' ? <label class="fedit-check"><input type="checkbox" checked={depth} data-act="remember-depth" onChange={(e) => { const on = (e.currentTarget as HTMLInputElement).checked; featureMemory.rememberDepth = on; setDepth(on); }} /> {t('opt.memory.depth')}</label> : null}
      {done ? <span class="fedit-note">{t('opt.memory.resetDone')}</span> : <button type="button" class="linklike" data-act="reset-memory" onClick={() => { featureMemory.reset(p.type); setDone(true); }}>{t('opt.memory.reset')}</button>}
    </div>
  );
}

export function optionsFor(a: OptionsArgs & { eff: Wire }, doc: PartDoc | null = null, actions?: ThinActions): OptionsResult | null {
  const r = optionsForType(a, doc, actions);
  const type = String(a.eff.type ?? '');
  return r && remembersType(type) ? { ...r, node: <>{r.node}<MemoryFooter type={type} /></> } : r;
}
function optionsForType(a: OptionsArgs & { eff: Wire }, doc: PartDoc | null, actions?: ThinActions): OptionsResult | null {
  const type = String(a.eff.type ?? '');
  if (type === 'sketch' && isValidFrame(a.eff.frozenFrame)) {
    return { hide: new Set(['plane', 'frozenFrame']), node: <SketchReattachOptions eff={a.eff} change={a.change} doc={doc} /> };
  }
  const hide = managedPaths(type);
  if (!hide.size) return null;
  const common = { eff: a.eff, change: a.change };
  switch (type) {
    case 'extrude': return { hide, node: <ExtrudeOptions {...common} pickingPath={a.pickingPath} onPick={a.onPickRequest} revolve={false} doc={doc} actions={actions} /> };
    case 'revolve': return { hide: revolveAxisField(doc, a.eff) ? new Set([...hide, 'axis']) : hide, node: <ExtrudeOptions {...common} pickingPath={a.pickingPath} onPick={a.onPickRequest} revolve doc={doc} actions={actions} /> };
    case 'chamfer': return { hide, node: <ChamferOptions {...common} actions={actions} /> };
    case 'fillet': return { hide: filletFullRound(a.eff) ? new Set([...hide, 'edges']) : hide, node: <FilletOptions {...common} actions={actions} pickingPath={a.pickingPath} onPick={a.onPickRequest} /> };
    case 'shell': return { hide, node: <ShellOptions {...common} actions={actions} /> };
    case 'rib': return { hide, node: <RibOptions {...common} doc={doc} /> };
    case 'loft': return { hide, node: <LoftOptions {...common} doc={doc} pickingPath={a.pickingPath} onPick={a.onPickRequest} /> };
    case 'sweep': return { hide, node: <SweepOptions {...common} doc={doc} /> };
    case 'combine': return { hide, node: <CombineOptions {...common} /> };
    case 'sphere': return { hide, node: <SphereOptions {...common} doc={doc} /> }; case 'torus': case 'coil': return { hide, node: <SolidOptions {...common} doc={doc} /> };
    case 'cellGrid': return { hide, node: <CellGridOptions {...common} actions={actions} /> };
    case 'scale': return { hide, node: <ScaleOptions {...common} /> };
    case 'split': return { hide, node: <SplitOptions {...common} doc={doc} /> };
    case 'lipJoint': return { hide, node: <LipJointOptions {...common} doc={doc} /> };
    case 'moveFace': case 'pressPull': return !pressHasContinue(a.eff) ? null :  { hide, node: <PressPullOptions {...common} actions={actions} /> };
    case 'moveBody': return { hide, node: <MoveBodyOptions {...common} doc={doc} /> };
    case 'deleteBody': return { hide, node: <DeleteBodyOptions eff={a.eff} /> };
    case 'fill': return { hide, node: <FillOptions {...common} /> };
    case 'extend': return { hide, node: <ExtendOptions {...common} /> };
    case 'lpattern': case 'cpattern': case 'mirror': case 'curvepattern': return { hide, node: <><RefOptions {...common} doc={doc} /><PatternOptions {...common} doc={doc} pickingPath={a.pickingPath} onPick={a.onPickRequest} /></> };   case 'draft': case 'splitLine': case 'axis': return { hide, node: <RefOptions {...common} doc={doc} /> };
    case 'knit': return { hide, node: <KnitOptions {...common} doc={doc} /> };
    case 'thicken': return { hide, node: <><ThickenSurfaces {...common} doc={doc} actions={actions} pickingPath={a.pickingPath} onPick={a.onPickRequest} /><ThickenOptions {...common} doc={doc} actions={actions} /></> };
    case 'sheetRules': case 'baseFlange': case 'contourFlange': case 'edgeFlange': case 'hem': case 'fold': case 'sheetConvert': case 'sheetCut': case 'sheetCorner': case 'hingeLine': case 'foldCheck':
      return sheetOptionsFor(type, { ...common, doc, pickingPath: a.pickingPath, onPick: a.onPickRequest });
    case 'plane': return { hide, node: <PlaneOptions {...common} doc={doc} /> };
    case 'connector': return { hide, node: <ConnectorOptions {...common} doc={doc} pickingPath={a.pickingPath} onPick={a.onPickRequest} /> };
    case 'trimSurface': return { hide, node: <TrimOptions {...common} doc={doc} /> };
    case 'projectCurve': return { hide, node: <ProjectCurveOptions {...common} doc={doc} pickingPath={a.pickingPath} onPick={a.onPickRequest} /> };
    case 'editCurve': return { hide, node: <EditCurveOptions {...common} doc={doc} /> };
    case 'offsetCurve': return { hide, node: <OffsetCurveOptions {...common} doc={doc} pickingPath={a.pickingPath} onPick={a.onPickRequest} /> };
    case 'boundarySurface': return { hide, node: <BoundarySurfaceOptions {...common} doc={doc} actions={actions} pickingPath={a.pickingPath} onPick={a.onPickRequest} /> };
    case 'compositeCurve': return { hide, node: <CompositeCurveOptions {...common} doc={doc} /> };
    case 'sweepSurface': return { hide, node: <SweepSurfaceOptions {...common} doc={doc} /> };
    case 'blendSurface': return { hide, node: <BlendSurfaceOptions {...common} actions={actions} pickingPath={a.pickingPath} onPick={a.onPickRequest} /> };
    case 'freeform': return { hide, node: <FreeformOptions {...common} doc={doc} pickingPath={a.pickingPath} onPick={a.onPickRequest} /> };
    default: return null;
  }
}
