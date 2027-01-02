// Three.js scene for one body: shaded mesh, feature edges, face highlight, picking, standard views.
// Draws on demand (a dirty flag), uses the kernel normals as given, and keeps all geometry in plain
// typed arrays (nothing here is reactive).
import * as THREE from 'three'; import { withEdges } from './previewEdges';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { OrbitRig } from './orbitrig';
import { PenGuard, TouchGuard } from './touchguard';
import { groundPlane, poseForDirection, switchUpAxis, upVector, viewDirection, type OrbitMode, type OrbitPivot, type UpAxis } from './camerarig';
import { backToFront, finishParams, hiddenSets, lookMaterial, looksTinted, lookOpacity, pickThrough, rangeCentre, rangeSphere, separateBodies, sortTrianglesBackToFront, triangleCentroids, withoutFaces, PICK_OPACITY, type BodyViewSpec } from './bodyview';
import { groupByFace, edgeSegments, visibleEdges, namesBox, nameOwner, withoutOwned, positionsBox, type BodyMesh, type Grouped } from './meshgeom';
import { pickFace, nearestEdge } from './pick';
import { LiveStage } from './liveLayer';
import { sketchPolylines, selectedSketchPolylines, curvePolylines, planeOutlines, axisLines, type Polyline } from './layers';
import { smoothNormals } from './smoothNormals';
import { StudioRender, syncGpu, STUDIO_BG, STUDIO_ENV_BOOST, DEFAULT_BUDGET_MS } from './studioRender';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { ViewCube } from './viewcube';
import { DEFAULT_STEP, offPolePose, poseAngle, poseOfQuaternion, poseQuaternion, rollPose, snapPose, turnPose, type ViewPose, type ViewRoll, type ViewTurn } from './viewnav';
import { vertexName, pointOfName, BODY } from '@kit/store';
import { boxPick, type Project, type ScreenRect } from './boxselect';
import { buildBoxDimensions, label as textLabel } from './dimensions';
import { clampInsets, insetShift, NO_INSETS, sameInsets, type SafeInsets } from './safeArea';
import { constructionColour, CONSTRUCTION_PX } from './sketchLook';
import { bodyScreenPx, isRightClick, rightClickSlop, scaledPickTol } from './navTolerance';
import { navButtons, wheelFactor, zoomAbout, zoomedDistance } from './navButtons'; import { compileAhead } from './warm';
import { RefPlanes, PLANE_PICK_TOL, planeSheet, type RefPlaneId } from './refplanes';
import { HoverPlane, hoverQuad, type HoverPlaneRef } from './hoverPlane';
import { HandleLayer } from './handleLayer';
import { CageLayer, type CageSink } from './cageLayer';
import { drawnPoints, fitCamera, homeFit } from './fitFrame';
import type { CageMode, CageShape } from './cage';
import { TriBallLayer, type TriSink, type TriView } from './triballLayer';
import type { HandleDragSink, HandleSpec } from './handles';
export type { RefPlaneId } from './refplanes';
import { applyBodyLook, makeBodyMaterial, styleSpec, edgeColor, edgePixels, HIDDEN_EDGE_OPACITY, effectiveLight, backgroundColors, frostFor, materialParams, DEFAULT_APPEARANCE, type BodyLook, type LightPreset, type BackgroundMode, type EdgeWidth, type Appearance } from './styles';
import { installLook, type LookUniforms } from './lookshader';
import { PoseTexture, installPose, installLinePose, installHullPose, vertexPartIds, segmentPartIds, type Rig } from './posedraw';
import { onTexturesChanged } from './textures';
import { buildStudioEnv } from './studioEnv';
import { loadHdri, onHdriProviderChanged } from './hdri';
const TECHNICAL_FACE = '#f2f4f7';
import { makeHullMaterial } from './hull';
import { mergeBodies, mergedBox, SURFACE_TINT, type ViewSurface } from './surfaces';
import { AnalysisLayer } from './analysisLayer';
import { ContinuityLayer, type ContinuityPolyline, type ContinuityStyle } from './continuityLines';
import { KnurlLayer } from './knurlview';
import { MeshLayer, type MeshView } from './meshlayer';
import { DEFAULT_ANALYSIS, sanitizeAnalysis, type AnalysisOptions, type ExactCurvatureBody, type Legend } from './analysis';
import { markerSegments, markerColor, MARKER_HALF_PX, ANCHOR_HALF_PX, type MarkerStyle } from './snapMarks';
import { cursorFor, type CursorContext } from './cursorPolicy';
import { adaptiveGrid } from './gridSpacing';
import { planeToWorld, rayPlane, planeHidden, lookNormalPose, sketchEditPolylines, sketchEditFit, sketchFitParts, sketchPointWorld, lookAngleDeg, pointsInView, keepsSketchDrag } from './sketchedit';
import { threadHelix } from './threadHelix';

export interface ViewFrame {
  o: number[];
  x: number[];
  y: number[];
  z: number[];
}

/** The soft tint of a feature hovered in the history tree (fill and lines): a pale amber, quieter than the hover and selection colours. */
/** Above this many transparent triangles the per-frame triangle sort is skipped (the body order and the back/front passes remain). */
const GLASS_SORT_MAX_TRIS = 400_000;
const FEATURE_HOVER = 0xffd98a;
const FEATURE_HOVER_LINE = 0xf2a93b;
const SKETCH_SELECTED_LINE = 0x0b74dc;

export interface ViewBody {
  mesh: BodyMesh;
  edges: Array<{ key?: string; pts: number[][] }>;
  box: { min: number[]; max: number[] };
  sketches?: Array<{ id: string; frame: ViewFrame; sketch: unknown }>;
  curves?: Array<{ id: string; pts: number[][] }>;
  planes?: Array<{ id: string; frame: ViewFrame }>;
  markers?: unknown[];
  /** Surface bodies (sheets), drawn with the solid in a tint; each can be hidden by its feature id. */
  surfaces?: ViewSurface[];
}

/** A left-drag on the body that the app handles itself (see Viewport.setPartDragHook). `begin` answers true to take the drag. */
export interface PartDragHook {
  begin(face: string | null, point: [number, number, number], x: number, y: number): boolean;
  move(x: number, y: number): void;
  end(moved: boolean): void;
}

/** What the catalog wants from the pointer while a shape is armed (see Viewport.setPlacementHook). */
export interface PlacementHook {
  move(x: number, y: number, mods: { alt: boolean }): void;
  tap(x: number, y: number, mods: { alt: boolean }): void;
  leave?(): void;
}

/** Append a typed-array slice to a plain array without spreading it (a spread of a big face overflows the call stack). */
function pushAll(out: number[], src: ArrayLike<number>): void { for (let i = 0; i < src.length; i++) out.push(src[i]); }

export type PickMode = 'face' | 'edge' | 'vertex' | 'body';

/** A thread entry of the regen result (see the kernel's `thread` feature). */
export interface ViewThread {
  id: string; size: string; standard?: string; major: number; minor: number; pitch?: number; length: number;
  hand?: 'right' | 'left'; internal: boolean; modeled?: boolean; start: number[]; dir: number[];
  /** Set on the copies a pattern or mirror makes of a thread: the id of the thread they follow. */
  instanceOf?: string;
}

/** What the sketch-edit overlay draws: the solved sketch and its plane frame. */
export interface SketchEditShape {
  featureId: string;
  frame: ViewFrame;
  sketch: { points: Array<{ id: string; x: number; y: number }>; entities: Array<{ id: string; type: string; [key: string]: unknown }> };
}

export interface ViewportOptions {
  onPick(names: string[], additive: boolean, mode: PickMode): void;
  onHover(name: string | null): void;
  /** A click landed on a reference plane (shown for an empty part or by the tree) and on no body face. */
  onRefPlanePick?(id: RefPlaneId): void;
  /** The pointer is over a reference plane (and no body face), or left it (null): the plane lights up under the pointer. */
  onRefPlaneHover?(id: RefPlaneId | null): void;
  /** A click on a reference-plane FEATURE (a datum plane drawn in the viewport) that hit nothing else. */
  onPlaneFeaturePick?(id: string, additive: boolean): void;
  /** A sketch point is being dragged: plane coordinates of the pointer. */
  onSketchMove?(pointId: string, u: number, v: number): void;
  /** The point drag ended: the pointer went up, the press was cancelled, or the sketch went away under it. */
  onSketchDragEnd?(pointId: string): void;
  onUnderlayMove?(id: string, x: number, y: number, commit: boolean): void;
  /** A sketch tool is active: the pointer in plane coordinates (and in host pixels, for placing fields). */
  onSketchPointer?(ev: SketchPointerEvent): void;
  /** Select mode (no tool): a click that did not hit a point or start a drag, in plane coordinates. */
  onSketchSelect?(ev: SketchPointerEvent): void;
  /** Select mode: the pointer moved over the sketch (for hover highlights). */
  onSketchHover?(ev: SketchPointerEvent): void;
  /** Select mode: a double click on the sketch. */
  onSketchDouble?(ev: SketchPointerEvent): void;
  /** Right click (without a drag) on the canvas: what is under the pointer (a face, edge or corner name; null for empty space) and where, in client pixels. */
  onContextMenu?(name: string | null, x: number, y: number, mode: PickMode): void;
  /** A double click on a body face (not while a sketch is open): the name of the face under the pointer. */
  onBodyDouble?(face: string): void;
  /** A double tap (touch) on empty space: the app fits the view. */
  onEmptyDouble?(): void;
  /** A box was dragged in the 3D view (Box select mode, or Shift+drag from empty space): the names it picked in the current mode, and whether it adds to the selection. */
  onBoxSelect?(names: string[], additive: boolean, mode: PickMode): void;
  /** Select mode: a rubber band dragged on empty sketch space. `move` while dragging (pixels relative to the viewport element,
   *  `crossing` when dragged right to left), `end` on release with the corners in plane coordinates, `cancel` if it ended too small. */
  onSketchBox?(ev: SketchBoxEvent): void;
  /** The camera moved while a sketch is open: labels placed with `sketchToScreen` need repositioning. */
  onSketchView?(): void;
  /** The pointer moved over the sketch plane (any tool, at most once per frame): plane coordinates, plane units per pixel and the grid's minor spacing; null when it left. */
  /** The pointer over the model (not in a sketch): the world point on the surface under it, or null off the model. At most once per frame. */
  onHoverPoint?(p: [number, number, number] | null): void;
  /** The pointer on the sketch plane. `x`,`y` are its position in the viewport (px from its top left), `w`,`h` the viewport size and `touch` a finger (no hover). */
  onPlaneCursor?(c: { u: number; v: number; upp: number; grid: number; x?: number; y?: number; w?: number; h?: number; touch?: boolean } | null): void;
  /** The sketch view's scale changed (zoom, pan, orbit, a new sketch): plane units per pixel and the grid's minor spacing; null when the sketch closed. Not tied to the pointer. */
  onSketchZoom?(v: { upp: number; grid: number } | null): void;
  /** The surface analysis on screen changed: what its colour legend shows (null when nothing is drawn). */
  onAnalysisLegend?(legend: Legend | null): void;
}

export interface SketchBoxEvent {
  phase: 'move' | 'end' | 'cancel';
  /** Corners in pixels relative to the viewport element. */
  x0: number; y0: number; x1: number; y1: number;
  /** Dragged right to left: select what the box touches, not only what it contains. */
  crossing: boolean;
  /** Corners in plane coordinates (phase `end` only). */
  u0: number; v0: number; u1: number; v1: number;
  mods: { shift: boolean; ctrl: boolean; alt: boolean };
}

/** OrbitControls' one-finger action when it is to do nothing (any value it does not know). */
const TOUCH_NONE = -1 as THREE.TOUCH;
/** How far a finger may wander and still be a tap (CSS px), and how far in a fingertip's reach a sketch point is picked (CSS px). */
export const TOUCH_SLOP = 8;
export const PICK_RADIUS = 12, PICK_RADIUS_TOUCH = 24;

export interface SketchPointerEvent {
  /** `press`, `dragstart` and `cancel` come from a finger only: it went down (`press`), moved off the spot far enough to be a drag (`dragstart`, at the spot it went down: the
   *  tool's first point), or the gesture was abandoned (a second finger, a cancelled touch: whatever it began is to be dropped). A drag ends in a `click` where the finger lifts. */
  type: 'move' | 'click' | 'leave' | 'press' | 'dragstart' | 'cancel';
  /** Plane coordinates of the pointer. */
  u: number;
  v: number;
  /** Pointer position in pixels relative to the viewport element. */
  x: number;
  y: number;
  /** Snap radius in plane units (about 10 px at the current zoom). */
  tol: number;
  /** Grid spacing in plane units at the current zoom (a round number that keeps cells a comfortable size). */
  grid: number;
  mods: { shift: boolean; ctrl: boolean; alt: boolean };
  /** What made the event: the app raises the on-screen keyboard from a finger or pen lift only. Absent on events that carry no pointer (leave, cancel). */
  pointerType?: 'mouse' | 'pen' | 'touch';
}

/** What a sketch tool wants drawn while it works (plane coordinates). */
export type SketchPreviewShape =
  | { kind: 'line'; a: { x: number; y: number }; b: { x: number; y: number }; /** a construction entity: drawn dashed, as it is unselected */ dashed?: boolean }
  | { kind: 'circle'; c: { x: number; y: number }; r: number; dashed?: boolean }
  /** A dotted guide, for example from the point a shape is aligned with to the pointer. */
  | { kind: 'guide'; a: { x: number; y: number }; b: { x: number; y: number }; /** a guide through the model: drawn dashed in the model colour */ model?: boolean }
  /** A snap marker, sized in screen pixels: a square on a point, a triangle on a midpoint, a diamond on an
   *  alignment, a ring on the chain end that flips to an arc when the pointer rests on it. */
  | { kind: 'marker'; at: { x: number; y: number }; style: MarkerStyle; /** a snap onto the model rather than the sketch: drawn in the model colour */ model?: boolean };

export type StdView = 'iso' | 'front' | 'top' | 'right' | 'back' | 'left' | 'bottom';
import { SectionView } from './sectionView';
import { skyColors, sanitizeHour } from './sky';
import type { SectionSpec } from './section';
import { buildMeasureMarks, disposeMarks, type MeasureMark } from './measureMarks';
import { buildTrail } from './trailLine';
import type { UnderlayShape } from './underlay';
import { UnderlayLayer } from './underlayLayer';

export type StudioEdges = 'normal' | 'light' | 'none';
export class Viewport {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly scene = new THREE.Scene();
  private readonly controls: OrbitControls;
  private readonly rig: OrbitRig;
  private upAxis: UpAxis = 'y';
  /** Preference: how far a wheel turn zooms, relative to the default (1). */
  private zoomSpeed = 1;
  private readonly raycaster = new THREE.Raycaster();
  readonly dom: HTMLCanvasElement;

  private mesh: THREE.Mesh | null = null;
  private readonly knurls = new KnurlLayer();
  private readonly refMeshes = new MeshLayer();
  private readonly continuity = new ContinuityLayer(this.scene);
  private readonly analysis = new AnalysisLayer(this.scene, (l) => this.opts.onAnalysisLegend?.(l));
  private analysisOpts: AnalysisOptions = DEFAULT_ANALYSIS;
  /** The kernel's exact curvature of the body on screen (null: the display mesh's estimate is used). */
  private exactCurv: ExactCurvatureBody[] | null = null;
  /** The colour attribute of the mesh without analysis (surface tints), and the polylines a comb is drawn over. */
  private baseTints: Float32Array | null = null;
  private combLines: number[][][] = [];
  private edgeLines: LineSegments2 | null = null;
  /** The edge lines with and without the tangent edges (null when there are none): the Tangent edges layer picks which the lines draw. */
  private edgeGeoAll: LineSegmentsGeometry | null = null;
  private edgeGeoCrease: LineSegmentsGeometry | null = null;
  private hull: THREE.Mesh | null = null;
  /** Per-body appearance and visibility (see setBodyView) and the meshes of the transparent bodies, drawn back to front after the opaque ones. */
  private bodyView: BodyViewSpec = { bodies: [], looks: {}, hidden: [] };
  private bodyViewBare: string | null = null;
  private glass: Array<{ mesh: THREE.Mesh; key: string; opacity: number; centre: THREE.Vector3; tris: Float32Array; index: Uint32Array; start: number }> = [];
  /** camera pose the glass triangles were last sorted for (position and look direction); null: sort at the next frame */
  private glassSortedFor: number[] | null = null;
  private glassFaces = new Set<string>();
  /** the bodies with a texture or clear coat: a mesh and a material of their own over their range of the shared buffer (see separateBodies) */
  private own: Array<{ mesh: THREE.Mesh; key: string }> = [];
  /** vertices of the shared buffer up to the end of the own bodies (the opaque ones come first): what the main mesh draws while the own meshes are folded back in */
  private ownEnd = 0; private opaqueEnd = 0;
  private faceLookMap = new Map<string, { color: string | null; roughness: number | null; metalness: number | null }>();
  private edgeMats: LineMaterial[] = [];
  private edgeWidth: EdgeWidth = 'thin';
  private silhouette = true; private darkBg = false;
  private lightPreset: LightPreset = 'studio';
  private lightIntensity = 1;
  private reflections = true;
  private compLooks = new Map<string, Appearance>();
  private envTex: THREE.Texture | null = null;
  /** the chosen HDRI environment (an id), the ones loaded so far (null: not available) and the ones being loaded */
  private hdriId: string | null = null;
  private readonly hdris = new Map<string, THREE.Texture | null>();
  private readonly hdriPending = new Set<string>();
  private offHdri: (() => void) | null = null;
  private readonly sunOffset = new THREE.Vector3();
  private highlight: THREE.Mesh | null = null;
  private sketchLines: THREE.LineSegments | LineSegments2 | null = null;
  private curveLines: THREE.LineSegments | LineSegments2 | null = null;
  private fatMaterials: LineMaterial[] = [];
  private dimGroup: THREE.Group | null = null;
  private sketchQuiet: LineSegments2 | null = null;
  private consumedSketches = new Set<string>();
  /** Sketches a feature already uses are drawn thin and quiet; the rest (still to be used) stay bright and thick. */
  setConsumedSketches(ids: string[]): void { this.consumedSketches = new Set(ids); }
  private planeLines: THREE.LineSegments | null = null;
  private activePlaneId: string | null = null;
  private activePlaneObj: THREE.Group | null = null;
  private planeQuads: Array<{ id: string; quad: number[][] }> = [];
  private axisLines: THREE.LineSegments | null = null;
  private grouped: Grouped | null = null;
  private edges: Array<{ key?: string; pts: number[][] }> = [];
  private box: { min: number[]; max: number[] } | null = null;

  private mode: PickMode = 'face';
  private dirty = true;
  private offTextures: (() => void) | null = null;
  private raf = 0;
  private disposed = false;
  private down: { x: number; y: number } | null = null;
  /** Cmd/Ctrl + left drag pans the view in a sketch (a click without movement stays a Ctrl-click). */
  private modPan: { x: number; y: number; moved: boolean } | null = null;
  private hoverPending: { x: number; y: number } | null = null;
  private lastHover: string | null = null;
  private lastRefHover: RefPlaneId | null = null;
  /** Auto pick: the corner, edge or face nearest the pointer is what hovers and clicks, instead of one kind chosen up front. */
  private auto = false;
  private kinds: Record<PickMode, boolean> = { face: true, edge: true, vertex: true, body: true };

  // Sketch-edit mode: overlay of the solved sketch, faded body, point dragging.
  private sketchEdit: SketchEditShape | null = null;
  private sketchOverlay: THREE.Group | null = null;
  /** The dashed material of the construction lines, resized with the zoom. */
  private constructionMat: LineMaterial | null = null;
  private sketchDrag: string | null = null;
  /** Rubber band in progress in Select mode: where it started (client pixels, element pixels, plane coordinates). */
  private rubber: { cx: number; cy: number; x: number; y: number; moved: boolean } | null = null;
  /** How defined each entity of the open sketch is (blue under, dark fully, red over); entities not listed stay blue. */
  private sketchDef: Record<string, 'under' | 'full' | 'over'> | null = null;
  private sketchDefLines: Array<THREE.LineSegments | LineSegments2 | THREE.Points> = [];
  /** Curves and points a conflicting constraint names: drawn in the conflict colour whatever the colouring setting. */
  private sketchConflict: { entities: Set<string>; points: Set<string> } | null = null;
  /** Curves and points that can still move (the Show freedom highlight): amber. */
  private sketchFree: { entities: Set<string>; points: Set<string> } | null = null;
  private sketchTool = false;
  private sketchPreviewGroup: THREE.Group | null = null;
  private sketchPreviewShapes: SketchPreviewShape[] = [];
  private sketchGridGroup: THREE.Group | null = null;
  private readonly underlays = new UnderlayLayer(this.scene, () => this.requestRender());
  private gridBase = 0;
  private gridVisible = true;
  private sketchRefreshPending = false;
  private sketchRefreshRaf = 0;
  private viewCube: ViewCube | null = null;
  /** A running camera animation (a view change by the cube or the arrow ring): from the camera's pose at the start to `to`, over `ms`. */
  private anim: { t0: number; ms: number; q0: THREE.Quaternion; q1: THREE.Quaternion; to: ViewPose; from: THREE.Vector3; target: THREE.Vector3; dist: number; distTo: number } | null = null;
  private readonly handleLayer: HandleLayer;
  private readonly cageLayer: CageLayer;
  private readonly triball: TriBallLayer;
  /** While set, a click on the body goes here (the name picked and the point on the surface) instead of selecting. */
  private pickIntercept: ((name: string | null, point: [number, number, number] | null) => void) | null = null; private interceptFaces = false;   // interceptFaces: given the face under the pointer, whatever the selection mode
  /** Asks the reference meshes along a click's ray (the app holds their picking trees); null: meshes are not picked. */
  private meshPicker: ((ray: { o: [number, number, number]; d: [number, number, number] }) => { name: string; t: number } | null) | null = null;
  private groundGrid: THREE.LineSegments | null = null;
  private static readonly SKETCH_FADE = 0.25;
  private readonly hemi = new THREE.HemisphereLight(0xffffff, 0x8a95a5, 0.18);
  private readonly sun = new THREE.DirectionalLight(0xffffff, 0.9);
  private look: BodyLook = { style: 'shadedEdges', ghostOpacity: 0.35, appearance: { ...DEFAULT_APPEARANCE } };
  private bgMode: BackgroundMode = 'theme';
  // ---- Studio render (opt-in, see studioRender.ts): contact shadow + AO, only on a still view ----
  private studioOn = false;
  private studio: StudioRender | null = null;
  /** time of the last camera change; AO waits STUDIO_IDLE_MS after it (and while a pointer is down or a view animation runs) */
  private lastCam = 0;
  private camActive = false;
  private studioTimer = 0;
  private studioEpoch = 0;
  private studioOff = false;
  private readonly studioBudget = { budgetMs: DEFAULT_BUDGET_MS };
  /** Studio edge lines: 'none' (no lines or outline, the default), 'light' (faint, thin), 'normal' */
  private studioEdges: StudioEdges = 'none';
  private rawNormals: Float32Array | null = null;
  /** milliseconds of the most recent frames by path (only filled by benchStudio) */
  readonly frameStats: { fast: number[]; quality: number[] } = { fast: [], quality: [] };
  private bgTexture: THREE.Texture | null = null;
  /** faint edges seen through the body (wireframe) */
  private hiddenEdgeLines: LineSegments2 | null = null;
  private bodyHidden = false;
  private hiddenIds = new Set<string>();
  private lastBody: ViewBody | null = null;

  constructor(private readonly host: HTMLElement, private readonly opts: ViewportOptions) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.NeutralToneMapping;   // keeps colours as they are and only rolls off the highlights
    this.renderer.toneMappingExposure = 1;
    this.dom = this.renderer.domElement;
    this.sectionView = new SectionView(this.scene, this.renderer);
    host.appendChild(this.dom);

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100000);
    this.camera.position.set(60, 50, 60);

    // before the orbit controls, so a handle gets the press first (see HandleLayer)
    this.handleLayer = new HandleLayer(this.dom, host, this.camera, () => { this.requestRender(); });
    this.cageLayer = new CageLayer(this.dom, (p) => this.screenOf(p), () => { this.requestRender(); }, (x, y) => this.rayOf(x, y));
    this.triball = new TriBallLayer(this.dom, host, this.camera, () => { this.requestRender(); });
    this.controls = new OrbitControls(this.camera, this.dom);
    this.rig = new OrbitRig(this.camera, this.controls, this.dom, {
      pickPoint: (x, y) => this.orbitPoint(x, y),
      selectionCentre: () => { const b = namesBox(this.grouped, this.edges, [...this.selectedNames]); return b ? new THREE.Vector3((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2) : null; },
    });
    this.offHdri = onHdriProviderChanged(() => { for (const [k, v] of [...this.hdris]) if (v === null) this.hdris.delete(k); this.setLighting(this.lightPreset); this.requestRender(); });
    this.controls.addEventListener('start', () => { this.anim = null; this.camActive = true; this.lastCam = performance.now(); });
    this.controls.addEventListener('end', () => { this.camActive = false; this.lastCam = performance.now(); this.requestRender(); });   // a drag or a wheel turn takes the camera over from a running view animation
    this.offTextures = onTexturesChanged(() => { this.applyMeshLook(); this.requestRender(); });   // an image texture finished loading
    this.controls.addEventListener('change', () => { this.lastCam = performance.now(); if (this.ortho) this.updateClip(); this.requestRender(); this.scheduleSketchRefresh(); this.scheduleGroundRefresh(); this.reportSketchZoom(); });

    this.scene.add(this.hemi);
    this.sun.position.set(1, 2, 1.5);
    this.scene.add(this.sun);
    this.scene.add(this.refMeshes.group); this.refMeshes.onTexture = () => this.requestRender();
    try { this.envTex = buildStudioEnv(this.renderer); this.scene.environment = this.envTex; } catch { this.envTex = null; }   // no float targets: lit by the lamps alone
    this.setLighting(this.lightPreset);
    this.applyBackground();

    this.viewCube = new ViewCube(host, {
      snapTo: (dir) => this.snapView(dir),
      orbit: (dx, dy) => this.orbitBy(dx, dy),
      onChange: () => { this.requestRender(); },
    });
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const) window.addEventListener(t, this.onPenGuard, true);   // before everything else: a palm beside the pen is dropped here
    this.dom.addEventListener('pointerdown', this.onTouchDown, true);   // first: a second finger must cancel what the other listeners are about to start
    window.addEventListener('pointerup', this.onTouchEnd);
    window.addEventListener('pointercancel', this.onTouchEnd);
    this.dom.addEventListener('pointercancel', this.onCancel);
    this.dom.addEventListener('pointerdown', this.onBoxDown, true);
    this.dom.addEventListener('pointerdown', this.midZoomDown, true);
    window.addEventListener('pointermove', this.midZoomMove);
    window.addEventListener('pointerup', this.midZoomUp, true);
    window.addEventListener('pointerup', this.onRightUp, true);
    window.addEventListener('pointermove', this.onBoxMove);
    window.addEventListener('pointerup', this.onBoxUp, true);
    this.dom.addEventListener('pointerdown', this.onPartDown, true);
    window.addEventListener('pointermove', this.onPartMove);
    window.addEventListener('pointerup', this.onPartUp, true);
    this.dom.addEventListener('pointerdown', this.onDown);
    this.dom.addEventListener('pointerup', this.onUp);
    this.dom.addEventListener('pointermove', this.onMove);
    this.dom.addEventListener('pointerleave', this.onLeave);
    this.dom.addEventListener('pointermove', this.onCursorMove);
    this.dom.addEventListener('pointerdown', this.onCursorMove);
    this.dom.addEventListener('pointerup', this.onCursorMove);
    window.addEventListener('keydown', this.onSpace);
    window.addEventListener('keyup', this.onSpace);
    this.dom.addEventListener('wheel', this.onSketchWheel, { capture: true, passive: false });
    this.dom.addEventListener('dblclick', this.onDouble);
    this.dom.addEventListener('contextmenu', this.onContext);
    this.dom.addEventListener('pointerdown', this.onRightDown);
    this.dom.addEventListener('pointerdown', this.onTouchGestureDown);
    this.dom.addEventListener('pointermove', this.onTouchGestureMove);
    this.dom.addEventListener('pointerup', this.onTouchGestureUp);
    this.dom.addEventListener('pointercancel', this.clearLongPress);
    this.resize();
    this.requestRender();
  }

  /** Re-read the page's background colour (after a theme change). */
  refreshTheme(): void {
    this.applyBackground();
    this.buildGroundGrid(this.box, true);
    this.viewCube?.refreshTheme();
  }

  setPickMode(mode: PickMode): void { this.mode = mode; }
  /** Auto pick on or off. It gives way to the chosen mode while a command is picking with its own (the pick intercept). */
  setAutoPick(on: boolean): void { this.auto = on; this.lastHover = null; this.hoverPending = null; this.setHover(null); }
  /** Which kinds the selection filter lets through (auto pick skips the others). */
  setPickKinds(k: Record<PickMode, boolean>): void { this.kinds = { ...k }; }

  private bodyList: Array<{ name: string; faces: string[] }> = [];
  private faceBody = new Map<string, string>();
  /** The bodies (connected sets of faces) the app found: Body pick mode and the highlight of a body name use them. */
  setBodies(bodies: Array<{ name: string; faces: string[] }>): void {
    this.bodyList = bodies;
    this.faceBody = new Map(bodies.flatMap((b) => b.faces.map((f) => [f, b.name] as const)));
  }
  private expandNames(names: string[]): string[] {
    if (!names.some((n) => n === BODY || n.startsWith('@body:'))) return names;
    const out: string[] = [];
    for (const n of names) {
      if (n === BODY) out.push(...(this.grouped?.ranges.map((r) => r.name) ?? []));
      else if (n.startsWith('@body:')) out.push(...(this.bodyList.find((b) => b.name === n)?.faces ?? []));
      else out.push(n);
    }
    return out;
  }

  private boxMode = false;
  private boxDrag: { x0: number; y0: number; id: number; add: boolean } | null = null;
  private boxEl: HTMLDivElement | null = null;
  /** Box select mode: a left drag draws a box instead of orbiting. */
  setBoxMode(on: boolean): void { this.boxMode = this.cageLayer.boxMode = on; this.dom.style.cursor = on ? 'crosshair' : ''; }
  isBoxMode(): boolean { return this.boxMode; }

  /** Ctrl (or Cmd) + middle drag zooms: up zooms in. OrbitControls would pan, so this takes the press first. */
  private midZoom: { y: number; id: number } | null = null;
  private midZoomDown = (e: PointerEvent): void => {
    if (e.button !== 1 || !(e.ctrlKey || e.metaKey) || this.sketchEdit) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    this.midZoom = { y: e.clientY, id: e.pointerId };
    try { this.dom.setPointerCapture(e.pointerId); } catch { /* synthetic events have no active pointer */ }
  };
  private midZoomMove = (e: PointerEvent): void => {
    const m = this.midZoom;
    if (!m) return;
    this.zoomBy(e.clientY - m.y);
    m.y = e.clientY;
  };
  private midZoomUp = (e: PointerEvent): void => {
    if (!this.midZoom || e.button !== 1) return;
    this.midZoom = null;
    e.stopImmediatePropagation();
  };
  private reportSketchZoom(): void {
    if (!this.sketchEdit || !this.opts.onSketchZoom) return;
    this.opts.onSketchZoom({ upp: this.sketchUnitsPerPixel(), grid: this.gridStep() });
  }

  /** Set the sketch view's scale (plane units per pixel) about the middle of the canvas: the Zoom % field of the status bar. */
  setSketchZoom(upp: number): void {
    const v = this.sketchEdit;
    if (!v || !(upp > 0) || !Number.isFinite(upp)) return;
    const r = this.dom.getBoundingClientRect();
    const uv = this.planeAt(r.left + r.width / 2, r.top + r.height / 2);
    const anchor = uv ? new THREE.Vector3(...planeToWorld(v.frame as never, uv[0], uv[1])) : this.controls.target.clone();
    const z = zoomAbout(this.camera.position, this.controls.target, anchor, upp / this.sketchUnitsPerPixel());
    this.camera.position.copy(z.position);
    this.controls.target.copy(z.target);
    this.updateClip();
    this.controls.update();
    this.reportSketchZoom();
    this.requestRender();
  }

  /** In a sketch the wheel (and a trackpad pinch) zooms about the point of the sketch plane under the pointer, so that point stays put: smooth, with
   *  the same step for any camera angle (the controls' own zoom-to-cursor aims at the depth of the orbit target, which jumps in an oblique view). */
  private onSketchWheel = (e: WheelEvent): void => {
    if (!this.sketchEdit) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const uv = this.planeAt(e.clientX, e.clientY);
    const v = this.sketchEdit;
    const anchor = uv ? new THREE.Vector3(...planeToWorld(v.frame as never, uv[0], uv[1])) : this.controls.target.clone();
    const z = zoomAbout(this.camera.position, this.controls.target, anchor, wheelFactor(e.deltaY, e.deltaMode, e.ctrlKey) ** this.zoomSpeed);
    this.camera.position.copy(z.position);
    this.controls.target.copy(z.target);
    this.updateClip();
    this.controls.update();
    this.requestRender();
  };

  /** Dolly towards (dy < 0, a drag up) or away from the target by a screen drag of dy pixels, scaled by the zoom speed preference (the keys and the Ctrl + middle drag use this path too, as the wheel does). */
  zoomBy(dy: number): void {
    const off = this.camera.position.clone().sub(this.controls.target);
    const len = zoomedDistance(off.length(), dy * this.zoomSpeed, this.controls.minDistance || 1e-3, this.controls.maxDistance || Infinity);
    this.camera.position.copy(this.controls.target).add(off.setLength(len));
    this.controls.update();
    this.requestRender();
  }

  /** The touch pointers that are down: a second one is a pinch or a two-finger pan, which must never select, drag a sketch point or draw a band. */
  private touch = new TouchGuard();
  /** A finger is drawing with the active sketch tool: where it went down and whether it has moved far enough to be a drag. */
  private touchDraw: { id: number; x0: number; y0: number; started: boolean; type: 'touch' | 'pen' } | null = null;
  private onTouchDown = (e: PointerEvent): void => { if (this.touch.down(e)) this.cancelGesture(); };
  /** A palm resting beside the pen is dropped before any other handler sees it (see PenGuard). */
  private pen = new PenGuard();
  private onPenGuard = (e: PointerEvent): void => { if (this.pen.drop(e, this.dom.contains(e.target as Node))) e.stopImmediatePropagation(); };
  /** Runs on the window after the canvas's own pointerup, so that handler still sees `multi` for the last finger of a pinch (no tap pick). */
  private onTouchEnd = (e: PointerEvent): void => this.touch.end(e);
  /** The system took the pointer (a scroll or a palm, a call coming in, the finger left the screen): there will be no pointerup. */
  private onCancel = (): void => { this.suppressUp = false; this.cancelGesture(); };
  /** Let go of the point being dragged (if any) and say so: the app takes the drop (or the refusal) as one step. */
  private endSketchDrag(): void {
    const id = this.sketchDrag;
    this.sketchDrag = null;
    if (id) this.opts.onSketchDragEnd?.(id);
  }
  // ---- touch gestures: a long press opens the context menu (a timer of our own: Safari on iOS sends no contextmenu), a double tap on empty space fits the view,
  // and a double tap on a body face does what a double click does (opens the feature that made it)
  private press: { id: number; x: number; y: number; t: number; timer: ReturnType<typeof setTimeout> | null; fired: boolean } | null = null;
  private lastTap: { t: number; x: number; y: number } | null = null;
  private longPressAt = 0;
  private touchDoubleAt = 0;
  private static readonly LONG_PRESS_MS = 550;
  private static readonly TAP_SLOP = 10;
  private static readonly DOUBLE_TAP_MS = 350;
  private onTouchGestureDown = (e: PointerEvent): void => {
    if (e.pointerType !== 'touch' || !e.isPrimary) return;
    this.clearLongPress();
    if (this.touch.multi) return;
    const { clientX: x, clientY: y, pointerId: id } = e;
    const arm = !(this.sketchEdit && this.sketchTool) && !this.placement;   // a drawing tool owns the finger; a catalog placement owns the tap
    const timer = arm ? setTimeout(() => {
      const p = this.press;
      if (!p || p.id !== id || this.touch.multi) return;
      p.fired = true; p.timer = null;
      this.longPressAt = Date.now();
      this.suppressUp = true;   // lifting the finger is not a pick
      this.showContext(x, y);
    }, Viewport.LONG_PRESS_MS) : null;
    this.press = { id, x, y, t: Date.now(), timer, fired: false };
  };
  private onTouchGestureMove = (e: PointerEvent): void => {
    const p = this.press;
    if (p && e.pointerId === p.id && p.timer && Math.hypot(e.clientX - p.x, e.clientY - p.y) > Viewport.TAP_SLOP) { clearTimeout(p.timer); p.timer = null; }
  };
  private onTouchGestureUp = (e: PointerEvent): void => {
    const p = this.press;
    if (!p || e.pointerId !== p.id) return;
    this.clearLongPress();
    if (p.fired || this.touch.multi || this.sketchEdit || this.placement) { this.lastTap = null; return; }
    const now = Date.now();
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > Viewport.TAP_SLOP || now - p.t > Viewport.LONG_PRESS_MS) { this.lastTap = null; return; }   // a drag, not a tap
    const prev = this.lastTap;
    if (prev && now - prev.t < Viewport.DOUBLE_TAP_MS && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 30) {
      this.lastTap = null;
      this.touchDoubleAt = now;
      const face = this.nameAt(this.hit(e.clientX, e.clientY));
      if (face) this.opts.onBodyDouble?.(face); else this.opts.onEmptyDouble?.();
      return;
    }
    this.lastTap = { t: now, x: e.clientX, y: e.clientY };
  };
  private clearLongPress = (): void => { if (this.press?.timer) clearTimeout(this.press.timer); this.press = null; };

  /** Abandon the press in progress: no click, no rubber band, no point drag, no box, and the orbit controls back on. */
  cancelGesture(): void {
    if (this.press?.timer) clearTimeout(this.press.timer);   // a finger that turns into a pinch is no long press
    this.press = null;
    this.down = null;
    if (this.touchDraw) { this.touchDraw = null; this.opts.onSketchPointer?.({ type: 'cancel', u: 0, v: 0, x: 0, y: 0, tol: 0, grid: 0, mods: { shift: false, ctrl: false, alt: false } }); }
    if (this.rubber) {
      const moved = this.rubber.moved;
      this.rubber = null;
      if (moved) this.opts.onSketchBox?.({ phase: 'cancel', x0: 0, y0: 0, x1: 0, y1: 0, crossing: false, u0: 0, v0: 0, u1: 0, v1: 0, mods: { shift: false, ctrl: false, alt: false } } as never);
    }
    this.endSketchDrag();
    this.modPan = null;
    this.midZoom = null;
    if (this.boxDrag) {
      try { this.dom.releasePointerCapture(this.boxDrag.id); } catch { /* not captured */ }
      this.boxDrag = null;
      this.boxEl?.remove();
      this.boxEl = null;
    }
    this.controls.enabled = true;
  }

  private partDrag: PartDragHook | null = null;
  private partDragging: { id: number; x0: number; y0: number; moved: boolean } | null = null;
  /**
   * Let the app take a left-drag that starts on the body (the Motion tab drags a part to move the mechanism). While a hook is set, a press
   * on the body calls `begin` with the face under the pointer and the world point; when it answers true, orbiting is off for that drag, `move`
   * follows the pointer once it has gone a few pixels and `end` says whether it moved (a press that did not move is still an ordinary click).
   * null gives the left button back to orbiting and selecting.
   */
  setPartDragHook(hook: PartDragHook | null): void {
    if (!hook && this.partDragging) this.finishPartDrag();
    this.partDrag = hook;
  }
  /** The screen position (client pixels) of a world point; null behind the camera. */
  screenOf(p: [number, number, number]): [number, number] | null {
    const r = this.host.getBoundingClientRect();
    const v = new THREE.Vector3(p[0], p[1], p[2]).project(this.camera);
    if (v.z > 1 || v.z < -1) return null;
    return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
  }
  private finishPartDrag(): void {
    const d = this.partDragging;
    if (!d) return;
    this.partDragging = null;
    this.controls.enabled = true;
    try { this.dom.releasePointerCapture(d.id); } catch { /* not captured */ }
    this.partDrag?.end(d.moved);
    if (d.moved) this.suppressUp = true;
  }
  private onPartDown = (e: PointerEvent): void => {
    if (!this.partDrag || this.touch.multi || e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    if (this.sketchEdit || this.placement || this.pickIntercept || this.boxMode || this.boxDrag) return;
    const h = this.hit(e.clientX, e.clientY);
    if (!h) return;
    if (!this.partDrag.begin(this.nameAt(h), [h.point.x, h.point.y, h.point.z], e.clientX, e.clientY)) return;
    this.partDragging = { id: e.pointerId, x0: e.clientX, y0: e.clientY, moved: false };
    this.controls.enabled = false;
    try { this.dom.setPointerCapture(e.pointerId); } catch { /* synthetic events have no active pointer */ }
  };
  private onPartMove = (e: PointerEvent): void => {
    const d = this.partDragging;
    if (!d || e.pointerId !== d.id) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 4) return;
    d.moved = true;
    this.partDrag?.move(e.clientX, e.clientY);
  };
  private onPartUp = (e: PointerEvent): void => {
    const d = this.partDragging;
    if (d && e.pointerId === d.id) this.finishPartDrag();
  };

  private onBoxDown = (e: PointerEvent): void => {
    if (this.touch.multi || e.button !== 0 || this.sketchEdit || this.placement || this.pickIntercept || !this.opts.onBoxSelect) return;
    // Box select mode starts anywhere; otherwise Shift+drag starting on empty space (a click on the body still adds to the selection)
    if (!this.boxMode && !(e.shiftKey && this.pickName(e.clientX, e.clientY) === null && !this.hit(e.clientX, e.clientY))) return;
    this.boxDrag = { x0: e.clientX, y0: e.clientY, id: e.pointerId, add: e.shiftKey };
    this.controls.enabled = false;
    try { this.dom.setPointerCapture(e.pointerId); } catch { /* synthetic events have no active pointer */ }
  };
  private onBoxMove = (e: PointerEvent): void => {
    const d = this.boxDrag;
    if (!d) return;
    if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 4 && !this.boxEl) return;
    if (!this.boxEl) {
      this.boxEl = document.createElement('div');
      this.boxEl.className = 'box-select';
      this.boxEl.style.cssText = 'position:absolute;pointer-events:none;z-index:5;box-sizing:border-box';
      this.host.appendChild(this.boxEl);
    }
    const r = this.host.getBoundingClientRect();
    const crossing = e.clientX < d.x0;
    const el = this.boxEl;
    el.style.left = Math.min(d.x0, e.clientX) - r.left + 'px'; el.style.top = Math.min(d.y0, e.clientY) - r.top + 'px';
    el.style.width = Math.abs(e.clientX - d.x0) + 'px'; el.style.height = Math.abs(e.clientY - d.y0) + 'px';
    el.dataset.kind = crossing ? 'crossing' : 'window';
    el.style.border = crossing ? '1.5px dashed #2f9e5b' : '1.5px solid #0b74dc';
    el.style.background = crossing ? 'rgba(47,158,91,.12)' : 'rgba(11,116,220,.12)';
  };
  private onBoxUp = (e: PointerEvent): void => {
    const d = this.boxDrag;
    if (!d) return;
    this.boxDrag = null;
    this.controls.enabled = true;
    try { this.dom.releasePointerCapture(d.id); } catch { /* not captured */ }
    const had = !!this.boxEl;
    this.boxEl?.remove(); this.boxEl = null;
    if (!had) {
      // no drag: a plain click in Box select mode is an ordinary pick
      if (this.boxMode) { const at = this.pickAt(e.clientX, e.clientY); this.opts.onPick(at.name ? [at.name] : [], e.shiftKey || e.ctrlKey || e.metaKey, at.mode); }
      this.suppressUp = true;
      return;
    }
    this.suppressUp = true;
    if (this.cageLayer.active) this.cageLayer.boxSelect({ x0: d.x0, y0: d.y0, x1: e.clientX, y1: e.clientY }, d.add || e.shiftKey); else this.opts.onBoxSelect?.(this.pickBox({ x0: d.x0, y0: d.y0, x1: e.clientX, y1: e.clientY }), d.add || e.shiftKey, this.boxKind());
  };
  private suppressUp = false;
  /** A box selects faces in auto pick, else the chosen kind. */
  private boxKind(): PickMode { return this.auto && !this.pickIntercept ? (this.kinds.face ? 'face' : this.kinds.edge ? 'edge' : this.kinds.vertex ? 'vertex' : 'body') : this.mode; }

  /** The names a screen-space box (client pixels) picks in the current mode; dragging right is a window, dragging left a crossing box. */
  pickBox(r: ScreenRect): string[] {
    const hostR = this.host.getBoundingClientRect();
    const v = new THREE.Vector3();
    const project: Project = (p) => {
      v.set(p[0], p[1], p[2]).project(this.camera);
      if (v.z > 1 || v.z < -1) return null;
      return [hostR.left + ((v.x + 1) / 2) * hostR.width, hostR.top + ((1 - v.y) / 2) * hostR.height];
    };
    return boxPick({ rect: r, crossing: r.x1 < r.x0, project, mode: this.boxKind(), grouped: this.grouped, edges: this.edges, bodies: this.bodyList, vertexName });
  }

  /** Direct-manipulation handles drawn over the model (arrows, dots, rings, plane squares). Null removes them. A drag is
   *  reported to `sink`; the handle never orbits the camera and never changes the selection. */
  setHandles(specs: HandleSpec[] | null, sink: HandleDragSink | null, onShape?: ((faceName: string) => boolean) | null): void {
    // `onShape`: pressing and dragging on a face it accepts moves the shape (the move pad's drag); a plain click still selects
    this.handleLayer.set(specs, sink, onShape ? {
      hit: (x, y) => { const h = this.hit(x, y); const n = this.nameAt(h); return h && n && onShape(n) ? [h.point.x, h.point.y, h.point.z] : null; },
      click: (e) => { this.down = { x: e.clientX, y: e.clientY }; this.onUp(e); },
    } : null);
  }
  /** The positioning ball over the selection (null removes it); see triballLayer.ts. */
  setTriBall(view: TriView | null, sink: TriSink | null): void { this.triball.set(view, sink); }
  /** Move or recolour the ball without resetting a gesture. */
  setTriBallView(view: TriView | null): void { this.triball.setView(view); }
  /** Where the camera is, for the ball's view-axis rotation. */
  cameraPosition(): [number, number, number] { const c = this.camera.position; return [c.x, c.y, c.z]; }
  /** Where the camera is looking from and at, so a document tab can come back to it. */
  cameraState(): { pos: [number, number, number]; target: [number, number, number]; zoom: number; ortho: boolean } {
    const c = this.camera.position, t = this.controls.target;
    return { pos: [c.x, c.y, c.z], target: [t.x, t.y, t.z], zoom: this.camera.zoom, ortho: this.ortho };
  }
  setCameraState(s: { pos: [number, number, number]; target: [number, number, number]; zoom: number; ortho?: boolean }): void {
    this.anim = null;
    if (s.ortho !== undefined && s.ortho !== this.ortho) this.setOrtho(s.ortho);
    this.controls.target.set(...s.target);
    this.camera.position.set(...s.pos);
    this.camera.zoom = s.zoom;
    this.camera.updateProjectionMatrix();
    this.updateClip();
    this.controls.update();
    this.requestRender();
  }
  private flyRaf = 0;
  /** Move the camera to a saved state with a short ease (the direction turns about the target, the distance, target and zoom blend), unless the user prefers reduced motion. */
  flyToCamera(s: { pos: [number, number, number]; target: [number, number, number]; zoom: number; ortho?: boolean }, ms = 220): void {
    cancelAnimationFrame(this.flyRaf); this.flyRaf = 0;
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || ms <= 0 || typeof requestAnimationFrame !== 'function' || (s.ortho !== undefined && s.ortho !== this.ortho) || this.sketchEdit) { this.setCameraState(s); return; }
    this.anim = null;
    const t0v = this.controls.target.clone(), p0 = this.camera.position.clone(), z0 = this.camera.zoom;
    const t1v = new THREE.Vector3(...s.target), p1 = new THREE.Vector3(...s.pos);
    const d0 = p0.clone().sub(t0v), d1 = p1.clone().sub(t1v);
    const l0 = d0.length() || 1, l1 = d1.length() || 1;
    const q = new THREE.Quaternion().setFromUnitVectors(d0.clone().normalize(), d1.clone().normalize());
    const start = performance.now(), id = new THREE.Quaternion();
    const step = (now: number): void => {
      const k = Math.min(1, (now - start) / ms), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      const dir = d0.clone().normalize().applyQuaternion(id.clone().slerp(q, e));
      const t = t0v.clone().lerp(t1v, e);
      this.controls.target.copy(t);
      this.camera.position.copy(t).add(dir.multiplyScalar(l0 + (l1 - l0) * e));
      this.camera.zoom = z0 * Math.pow(s.zoom / z0, e);
      this.camera.updateProjectionMatrix(); this.updateClip(); this.controls.update(); this.requestRender();
      this.flyRaf = k < 1 && !this.disposed ? requestAnimationFrame(step) : 0;
      if (k >= 1) this.setCameraState(s);
    };
    this.flyRaf = requestAnimationFrame(step);
  }
  /** A camera was restored (a remembered view): do not frame the part when its body arrives. */
  holdFit(): void { this.needFit = false; }
  triBallScreen() { return this.triball.screen(); }
  triBallDragging(): boolean { return this.triball.dragging; }
  updateHandle(id: string, patch: Partial<HandleSpec>): void { this.handleLayer.patch(id, patch); } handlesUnder(left: number, top: number, w: number, h: number): boolean { return this.handleLayer.covers(left, top, w, h); } handleDragging(): boolean { return this.handleLayer.dragging; } handleHovered(): boolean { return this.handleLayer.hovered; }
  /** The body on screen while a face is pulled (liveLayer.ts, docs/live-pull-app.md). */
  readonly live = new LiveStage(() => ({
    scene: this.scene, grouped: this.glass.length || this.own.length || this.poseDraw ? null : this.grouped, edges: this.edges, mesh: this.mesh, hull: this.hull, lines: [this.edgeLines, this.hiddenEdgeLines],
    hide: [this.sketchLines, this.sketchQuiet, this.dimGroup, this.curveLines], clearTints: () => { this.dropFat(this.hoverObj); this.hoverObj = null; this.lastHover = null; this.setHighlight([]); },
    redraw: () => this.requestRender(), now: () => { if (this.raf) { cancelAnimationFrame(this.raf); this.frame(); } }, compile: (m) => { compileAhead(this.renderer, this.camera, this.scene, m); this.handleLayer.warm(this.renderer); } }));
  /** While set (the Measure tool), a click whose ray meets a reference mesh in front of the body picks the point there: `fn` answers with
   *  the selection name and the distance along the unit ray, and the name goes to `onPick` like any other. null: meshes are not picked. */
  setMeshPicker(fn: ((ray: { o: [number, number, number]; d: [number, number, number] }) => { name: string; t: number } | null) | null): void { this.meshPicker = fn; }
  /** Route the next clicks on the body to `fn` (a pick for the ball's menus); null restores selecting. */
  setPickIntercept(fn: ((name: string | null, point: [number, number, number] | null) => void) | null, o: { faces?: boolean } = {}): void { this.pickIntercept = fn; this.interceptFaces = !!o.faces; this.dom.style.cursor = fn ? 'crosshair' : ''; }
  /** `hold` is asked with the face under every press of the first button that hits no handle (handleLayer.ts, HandleGuard). */
  setPressGuard(hold: ((face: string | null, touch: boolean) => 'hold' | 'block' | null) | null, done: () => void = () => {}): void { this.applySketchButtons(!!hold); this.handleLayer.guard = hold ? { press: (x, y, touch) => hold(this.nameAt(this.hit(x, y)), touch), done: (e) => { done(); if (e) { this.down = { x: e.clientX, y: e.clientY }; this.onUp(e); } } } : null; }
  /** The control cage of a subdivision feature (points, edges, creases, selection), drawn over the part and pickable by `mode`; null removes it. */
  setCage(shape: CageShape | null, sink: CageSink | null, mode: CageMode = 'point'): void { this.cageLayer.set(shape, sink, mode); }
  cageActive(): boolean { return this.cageLayer.active; }
  /** The world ray through a client pixel (origin and unit direction). */
  rayOf(x: number, y: number): { origin: [number, number, number]; dir: [number, number, number] } {
    const r = this.host.getBoundingClientRect();
    const ndc = new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    const rc = new THREE.Raycaster(); rc.setFromCamera(ndc, this.camera);
    return { origin: [rc.ray.origin.x, rc.ray.origin.y, rc.ray.origin.z], dir: [rc.ray.direction.x, rc.ray.direction.y, rc.ray.direction.z] };
  }
  private cagePreview: THREE.Mesh | null = null;
  private cagePreviewOwnColours = false; private cageHideModel = false;
  setCageHideModel(hide: boolean): void { if (this.cageHideModel === hide) return; this.cageHideModel = hide; if (!hide) { this.releaseCageHide(); this.applyMeshLook(); } else { this.enforceCagePreview(); this.requestRender(); } }
  /** A triangle mesh shown instead of the model while the cage is dragged (the live preview); null puts the model back. */
  setCagePreview(m: { positions: ArrayLike<number>; normals: ArrayLike<number>; indices: ArrayLike<number>; colors?: ArrayLike<number>; legend?: Legend; edges?: ArrayLike<number> } | null): void {
    if (this.cagePreview) { this.scene.remove(this.cagePreview); this.cagePreview.geometry.dispose(); }
    this.cagePreview = null; this.cagePreviewOwnColours = false;
    if (!m) { this.releaseCageHide(); this.analysis.endPreview(); this.applyAnalysis(); this.applyOwnBodies(); this.applyGlassStyle(); this.enforceCagePreview(); this.requestRender(); return; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from(m.positions), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from(m.normals), 3));
    g.setIndex(Array.from(m.indices));
    const base = this.mesh?.material as THREE.MeshStandardMaterial | undefined;
    const mat = base && 'clone' in base ? base.clone() : new THREE.MeshStandardMaterial({ color: '#9fb4c4', roughness: 0.5, metalness: 0.3 });
    (mat as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    (mat as THREE.MeshStandardMaterial).vertexColors = false;
    if (m.colors) {   // already coloured (the exact curvature of a control net): drawn as it is, with its own legend
      g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from(m.colors), 3));
      (mat as THREE.MeshStandardMaterial).dispose();
      this.cagePreview = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false }));
      this.cagePreview.frustumCulled = false;
      this.cagePreviewOwnColours = true;
      this.analysis.setPreviewLegend(m.legend ?? null);
    } else {
    this.cagePreview = new THREE.Mesh(g, mat);
    this.cagePreview.frustumCulled = false;
    this.analysis.applyPreview(this.cagePreview, this.analysisOpts, ['shaded', 'translucent'].includes(styleSpec(this.look.style).faces));
    }
    this.scene.add(withEdges(this.cagePreview, m.edges));
    this.enforceCagePreview();
    this.requestRender();
  }

  /** Sketch-edit overlay: draw the solved sketch on its plane, fade the body and
   *  turn off body picking. null clears the overlay and restores everything. */
  setSketchEdit(v: SketchEditShape | null): void {
    this.clearSketchOverlay();
    if (this.groundGrid) { this.groundGrid.visible = !v && this.layerOn('grid'); if (!v && this.layerOn('grid')) this.buildGroundGrid(this.box); }   // the sketch has its own grid
    if (!v) { this.setSketchTool(false); this.disposeGroup(this.sketchGridGroup); this.sketchGridGroup = null; this.sketchDef = null; this.sketchConflict = null; this.sketchFree = null; }
    this.sketchDefLines = [];
    const leaving = !v && !!this.sketchEdit;
    // a drag goes on through the solver's new frames of the same sketch; it ends when the sketch or its point goes away
    if (!keepsSketchDrag(this.sketchDrag, this.sketchEdit, v)) this.endSketchDrag();
    this.sketchEdit = v;
    this.applySketchButtons();
    if (leaving) {
      // the sketch turned the camera's up to its own Y (a sketch on the top plane: the model's Z). Back to the up axis of the view, or the
      // view goes on orbiting about the sketch's axis while the cube shows the other one; a view straight along the up axis is nudged off it.
      const pose = switchUpAxis({ position: this.camera.position, target: this.controls.target }, this.upAxis);
      this.camera.up.copy(pose.up);
      this.camera.position.copy(pose.position);
      this.camera.lookAt(this.controls.target);
      this.controls.update();
    }
    if (!v) {
      this.applyMeshLook();   // the fade is gone: back to the style's own opacity
      this.requestRender();
      this.opts.onSketchZoom?.(null);
      return;
    }
    this.reportSketchZoom();
    // Fade the body so the sketch reads on top of it.
    this.applyMeshLook();   // applyBodyLook caps the opacity at SKETCH_FADE while a sketch is open
    if (this.sketchLines) this.sketchLines.visible = false; // no double-draw of the same sketch
    if (this.sketchQuiet) this.sketchQuiet.visible = false;
    const group = new THREE.Group();
    group.userData.pickable = false;
    // Solved entities as bright lines.
    const polys = sketchEditPolylines(v.sketch, v.frame as never, 'solid');
    const seg = this.segmentsOf(polys);
    if (seg.length) {
      const solved = this.fatSketchLines(seg, 0x0b74dc, 2.2);
      group.add(solved);
    }
    // Construction geometry: dashed, teal (a hue of its own, so it is not mistaken for a thin solid line), as heavy as the solid lines (it is never extruded)
    const cons = this.segmentsOf(sketchEditPolylines(v.sketch, v.frame as never, 'construction'));
    this.constructionMat = null;
    if (cons.length) {
      const lines = this.fatSketchLines(cons, constructionColour(this.darkBackground()), CONSTRUCTION_PX);
      const upp = this.sketchUnitsPerPixel();
      const mat = lines.material as LineMaterial;
      mat.dashed = true; mat.dashSize = upp * 7; mat.gapSize = upp * 4; mat.dashScale = 1;
      mat.defines.USE_DASH = '';
      mat.needsUpdate = true;
      lines.computeLineDistances();
      lines.renderOrder = 1;
      group.add(lines);
      this.constructionMat = mat;
    }
    // Points as a marker cloud.
    const world = sketchPointWorld(v.sketch.points, v.frame as never);
    if (world.length) {
      const pos = new Float32Array(world.length * 3);
      world.forEach((p, i) => { pos[i * 3] = p.xyz[0]; pos[i * 3 + 1] = p.xyz[1]; pos[i * 3 + 2] = p.xyz[2]; });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const dots = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x0b74dc, size: 7, sizeAttenuation: false }));
      group.add(dots);
    }
    this.scene.add(group);
    this.sketchOverlay = group;
    this.rebuildSketchDef();
    this.rebuildSketchGrid();
    this.requestRender();
  }

  setSketchUnderlay(s: UnderlayShape | null): void { this.underlays.setShapes(s ? [s] : []); }
  setUnderlays(shapes: UnderlayShape[]): void { this.underlays.setShapes(shapes); }
  setDraggableUnderlay(id: string | null): void { this.underlays.setDraggable(id); }

  /** Colour the sketch's geometry by how defined it is: dark when fully defined, red when over-constrained (blue stays for under-defined). Null clears. */
  setSketchDefinition(map: Record<string, 'under' | 'full' | 'over'> | null): void {
    this.sketchDef = map;
    this.rebuildSketchDef();
  }

  /** Draw the curves and points a conflicting constraint names in the conflict (red) colour. Null or empty clears. */
  setSketchConflicts(c: { entities: string[]; points: string[] } | null): void {
    this.sketchConflict = c && (c.entities.length || c.points.length) ? { entities: new Set(c.entities), points: new Set(c.points) } : null;
    this.rebuildSketchDef();
  }

  /** Draw the curves and points that still have freedom in amber (what Show freedom lists). Null or empty clears. */
  setSketchFreedom(c: { entities: string[]; points: string[] } | null): void {
    this.sketchFree = c && (c.entities.length || c.points.length) ? { entities: new Set(c.entities), points: new Set(c.points) } : null;
    this.rebuildSketchDef();
  }

  private rebuildSketchDef(): void {
    for (const l of this.sketchDefLines) { l.parent?.remove(l); l.geometry.dispose(); const m = l.material as THREE.Material; this.fatMaterials = this.fatMaterials.filter((x) => x !== (m as unknown)); m.dispose(); }
    this.sketchDefLines = [];
    const v = this.sketchEdit, group = this.sketchOverlay, map = this.sketchDef, bad = this.sketchConflict, free = this.sketchFree;
    this.requestRender();
    if (!v || !group || (!map && !bad && !free)) return;
    const bg = getComputedStyle(this.host).getPropertyValue('--vp-bottom').trim() || '#e6eaf0';
    const c = new THREE.Color(bg);
    const dark = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b < 0.4;
    const colours = { full: dark ? 0xf2f2f2 : 0x151515, over: 0xe03131, free: 0xf59f00 } as const;
    const stateOf = (id: string): 'under' | 'full' | 'over' | 'free' | undefined => (bad?.entities.has(id) ? 'over' : free?.entities.has(id) ? 'free' : map?.[id]);
    for (const state of ['full', 'free', 'over'] as const) {
      const ents = v.sketch.entities.filter((e) => stateOf(e.id) === state && e.construction !== true);
      if (!ents.length) continue;
      const seg = this.segmentsOf(sketchEditPolylines({ ...v.sketch, entities: ents }, v.frame as never, 'solid'));
      if (!seg.length) continue;
      const lines = this.fatSketchLines(seg, colours[state], 2.2);
      lines.renderOrder = 10;
      group.add(lines);
      this.sketchDefLines.push(lines);
    }
    for (const [set, colour, size] of [[free?.points, colours.free, 9], [bad?.points, colours.over, 7]] as const) {
      if (!set?.size) continue;
      const world = sketchPointWorld(v.sketch.points.filter((p) => set.has(p.id)), v.frame as never);
      if (!world.length) continue;
      const pos = new Float32Array(world.length * 3);
      world.forEach((p, i) => { pos[i * 3] = p.xyz[0]; pos[i * 3 + 1] = p.xyz[1]; pos[i * 3 + 2] = p.xyz[2]; });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const dots = new THREE.Points(geo, new THREE.PointsMaterial({ color: colour, size, sizeAttenuation: false }));
      dots.renderOrder = 11;
      group.add(dots);
      this.sketchDefLines.push(dots);
    }
  }

  /** A sketch tool is active: the pointer drives the tool instead of dragging points, and the left button
   *  no longer orbits (right button rotates, middle pans, the wheel zooms). */
  setSketchTool(on: boolean): void {
    this.sketchTool = on;
    this.endSketchDrag();
    this.dom.style.cursor = on ? 'crosshair' : '';
    this.applySketchButtons();
    if (!on) this.setSketchPreview([]);
  }

  /** In a sketch the left button picks and rubber-bands (tool or Select), so the right button turns the view and the middle one pans. */
  private applySketchButtons(guarded = !!this.handleLayer.guard): void {
    const sketching = this.sketchTool || !!this.sketchEdit;
    this.controls.zoomToCursor = sketching;   // in a sketch the wheel zooms towards the pointer, so a small detail can be reached without panning first
    this.controls.mouseButtons = navButtons(sketching);   // model: middle orbits, Shift+middle pans, Ctrl+middle zooms (midZoomDown)
    // a finger belongs to the active tool (press = first point, drag = size, lift = place); two fingers pan and pinch the view; where one finger on the part pulls, two turn it
    this.controls.touches = { ONE: this.sketchTool ? TOUCH_NONE : THREE.TOUCH.ROTATE, TWO: guarded && !sketching ? THREE.TOUCH.DOLLY_ROTATE : THREE.TOUCH.DOLLY_PAN };
  }

  /** Draw what the active tool is about to make: amber lines, dotted guides and snap markers, on top of everything. */
  setSketchPreview(shapes: SketchPreviewShape[]): void {
    this.sketchPreviewShapes = shapes;
    this.rebuildSketchPreview();
  }

  private disposeGroup(g: THREE.Group | null): void {
    if (!g) return;
    this.scene.remove(g);
    g.traverse((o) => {
      if (o instanceof THREE.LineSegments || o instanceof THREE.Line || o instanceof LineSegments2) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
    });
  }

  /** True when the viewport background is dark (the marker colours switch shade for contrast). */
  private darkBackground(): boolean {
    const c = new THREE.Color(getComputedStyle(this.host).getPropertyValue('--vp-bottom').trim() || '#e6eaf0');
    return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b < 0.4;
  }

  private rebuildSketchPreview(): void {
    this.disposeGroup(this.sketchPreviewGroup);
    this.sketchPreviewGroup = null;
    const v = this.sketchEdit;
    const shapes = this.sketchPreviewShapes;
    if (!v || !shapes.length) { this.requestRender(); return; }
    const frame = v.frame as never;
    const upp = this.sketchUnitsPerPixel();
    const solid: number[] = [];
    const dstrokes: number[] = [];   // the same for construction entities, dashed
    const strokes: number[] = [];   // the lines and circles being drawn: thick, with a dark casing, so they read over the grid and a pale face
    const dotted: number[] = [];
    const msolid: number[] = [];
    const mdotted: number[] = [];
    const seg = (out: number[], p: { x: number; y: number }, q: { x: number; y: number }) => { out.push(...planeToWorld(frame, p.x, p.y), ...planeToWorld(frame, q.x, q.y)); };
    const loop = (out: number[], pts: Array<{ x: number; y: number }>) => { for (let i = 0; i < pts.length; i++) seg(out, pts[i], pts[(i + 1) % pts.length]); };
    for (const sh of shapes) {
      const mdl = sh.kind !== 'line' && sh.kind !== 'circle' && sh.model === true;
      const S = mdl ? msolid : solid, D = mdl ? mdotted : dotted;
      if (sh.kind === 'line') seg(sh.dashed ? dstrokes : strokes, sh.a, sh.b);
      else if (sh.kind === 'guide') seg(D, sh.a, sh.b);
      else if (sh.kind === 'circle') {
        const n = 64;
        for (let i = 0; i < n; i++) {
          const a0 = (i / n) * Math.PI * 2;
          const a1 = ((i + 1) / n) * Math.PI * 2;
          seg(sh.dashed ? dstrokes : strokes, { x: sh.c.x + sh.r * Math.cos(a0), y: sh.c.y + sh.r * Math.sin(a0) }, { x: sh.c.x + sh.r * Math.cos(a1), y: sh.c.y + sh.r * Math.sin(a1) });
        }
      } else {
        const k = upp * (sh.style === 'anchor' ? ANCHOR_HALF_PX : MARKER_HALF_PX);
        // drawn three times, a fraction of a pixel apart, so the 1 px line reads about 2 px thick (stays legible over the grid and the geometry)
        for (const [dx, dy] of [[0, 0], [upp * 0.7, 0], [0, upp * 0.7]]) for (const [p, q] of markerSegments(sh.style, sh.at.x + dx, sh.at.y + dy, k)) seg(S, p, q);
      }
    }
    const group = new THREE.Group();
    group.userData.pickable = false;
    for (const [list, dash] of [[strokes, false], [dstrokes, true]] as const) {
      if (!list.length) continue;
      // a wide dark casing under the sketch-orange stroke: the 1 px line was lost between the grid lines on a pale face
      for (const [width, color, opacity, order] of [[5, 0x0d1117, 0.55, 18], [2.6, 0xe8730c, 1, 20]] as const) {
        const geo = new LineSegmentsGeometry();
        geo.setPositions(list);
        const mat = new LineMaterial({ color, linewidth: width, worldUnits: false, depthTest: false, transparent: true, opacity });
        mat.resolution.set(Math.max(1, this.host.clientWidth), Math.max(1, this.host.clientHeight));
        if (dash) { mat.dashed = true; mat.dashSize = upp * 7; mat.gapSize = upp * 4; mat.dashScale = 1; mat.defines.USE_DASH = ''; mat.needsUpdate = true; }
        const fat = new LineSegments2(geo, mat);
        if (dash) fat.computeLineDistances();
        fat.renderOrder = order;
        fat.userData.pickable = false;
        group.add(fat);
      }
    }
    if (solid.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(solid), 3));
      const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: markerColor(false, this.darkBackground()), depthTest: false, transparent: true }));
      lines.renderOrder = 20;
      group.add(lines);
    }
    if (dotted.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(dotted), 3));
      const mat = new THREE.LineDashedMaterial({ color: markerColor(false, this.darkBackground()), dashSize: upp * 4, gapSize: upp * 4, depthTest: false, transparent: true, opacity: 0.85 });
      const lines = new THREE.LineSegments(geo, mat);
      lines.computeLineDistances();
      lines.renderOrder = 19;
      group.add(lines);
    }
    // snaps onto the model: a distinct colour, so they are not mistaken for the sketch's own
    for (const [pts, dashed] of [[msolid, false], [mdotted, true]] as const) {
      if (!pts.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts), 3));
      const mat = dashed ? new THREE.LineDashedMaterial({ color: markerColor(true, this.darkBackground()), dashSize: upp * 6, gapSize: upp * 4, depthTest: false, transparent: true, opacity: 0.9 }) : new THREE.LineBasicMaterial({ color: markerColor(true, this.darkBackground()), depthTest: false, transparent: true });
      const lines = new THREE.LineSegments(geo, mat);
      if (dashed) lines.computeLineDistances();
      lines.renderOrder = 21;
      group.add(lines);
    }
    this.scene.add(group);
    this.sketchPreviewGroup = group;
    this.requestRender();
  }

  /** The grid for the current zoom: minor spacing 8 to 80 px apart (see gridSpacing.ts), from the user's base spacing or automatic. */
  private gridSpec() { return adaptiveGrid(this.sketchUnitsPerPixel(), this.gridBase); }
  private gridStep(): number { return this.gridSpec().minor; }

  /** The user's grid spacing in plane units (0 = automatic), and whether the grid lines are shown. */
  setSketchGrid(opts: { base?: number; visible?: boolean }): void {
    if (opts.base !== undefined) this.gridBase = opts.base;
    if (opts.visible !== undefined) this.gridVisible = opts.visible;
    this.rebuildSketchGrid();
    this.requestRender();
  }
  /** Current sketch view numbers for the status bar: plane units per pixel and the grid's minor spacing. */
  sketchViewInfo(): { upp: number; grid: number; majorEvery: number } | null {
    if (!this.sketchEdit) return null;
    const g = this.gridSpec();
    return { upp: this.sketchUnitsPerPixel(), grid: g.minor, majorEvery: g.majorEvery };
  }

  /** The grid on the sketch plane (finer lines, stronger every fifth), the u and v axes through the origin and an
   *  origin marker. Rebuilt when the camera moves, because the step follows the zoom. */
  private rebuildSketchGrid(): void {
    this.disposeGroup(this.sketchGridGroup);
    this.sketchGridGroup = null;
    const v = this.sketchEdit;
    if (!v) { this.requestRender(); return; }
    const frame = v.frame as never;
    const r = this.dom.getBoundingClientRect();
    const corners = [[r.left, r.top], [r.right, r.top], [r.right, r.bottom], [r.left, r.bottom]].map(([x, y]) => this.planeAt(x, y));
    if (corners.some((c) => c === null)) { this.requestRender(); return; }
    const us = corners.map((c) => c![0]);
    const vs = corners.map((c) => c![1]);
    const spec = this.gridSpec();
    const step = spec.minor;
    const pad = step * 2;
    const u0 = Math.floor((Math.min(...us) - pad) / step);
    const u1 = Math.ceil((Math.max(...us) + pad) / step);
    const v0 = Math.floor((Math.min(...vs) - pad) / step);
    const v1 = Math.ceil((Math.max(...vs) + pad) / step);
    if ((u1 - u0) * 1 > 400 || (v1 - v0) > 400) { this.requestRender(); return; }
    const css = getComputedStyle(this.host);
    const colour = (name: string, fallback: string) => new THREE.Color(css.getPropertyValue(name).trim() || fallback);
    const minor: number[] = [];
    const major: number[] = [];
    const add = (out: number[], a: [number, number], b: [number, number]) => { out.push(...planeToWorld(frame, a[0], a[1]), ...planeToWorld(frame, b[0], b[1])); };
    const uMin = u0 * step, uMax = u1 * step, vMin = v0 * step, vMax = v1 * step;
    const every = spec.majorEvery;
    if (this.gridVisible) {
    for (let i = u0; i <= u1; i++) if (i !== 0) add(i % every === 0 ? major : minor, [i * step, vMin], [i * step, vMax]);
    for (let j = v0; j <= v1; j++) if (j !== 0) add(j % every === 0 ? major : minor, [uMin, j * step], [uMax, j * step]);
    }
    const group = new THREE.Group();
    group.userData.pickable = false;
    const layer = (verts: number[], color: THREE.Color, opacity: number, order: number) => {
      if (!verts.length) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3));
      const l = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity }));
      l.renderOrder = order;
      group.add(l);
    };
    layer(minor, colour('--line-soft', '#cdd3da'), 0.9, 1);
    layer(major, colour('--line', '#aab2bd'), 1, 2);
    const axisU: number[] = [];
    const axisV: number[] = [];
    if (uMin <= 0 && uMax >= 0) add(axisV, [0, vMin], [0, vMax]);
    if (vMin <= 0 && vMax >= 0) add(axisU, [uMin, 0], [uMax, 0]);
    layer(axisU, new THREE.Color(0xd05a4a), 1, 3);
    layer(axisV, new THREE.Color(0x4aa86a), 1, 3);
    // origin marker: a small ring where the axes cross
    const k = this.sketchUnitsPerPixel() * 6;
    const ring: number[] = [];
    for (let i = 0; i < 24; i++) {
      const a0 = (i / 24) * Math.PI * 2, a1 = ((i + 1) / 24) * Math.PI * 2;
      add(ring, [k * Math.cos(a0), k * Math.sin(a0)], [k * Math.cos(a1), k * Math.sin(a1)]);
    }
    layer(ring, colour('--text-2', '#7a8591'), 1, 4);
    this.scene.add(group);
    this.sketchGridGroup = group;
    this.requestRender();
  }

  /** Camera moved: rebuild what depends on the zoom (grid step, marker sizes), at most once per frame. */
  private scheduleSketchRefresh(): void {
    if (!this.sketchEdit || this.sketchRefreshPending) return;
    this.sketchRefreshPending = true;
    this.sketchRefreshRaf = requestAnimationFrame(() => {
      this.sketchRefreshPending = false; this.sketchRefreshRaf = 0;
      if (!this.sketchEdit) return;
      this.rebuildSketchGrid();
      this.rebuildSketchPreview();
      if (this.constructionMat) { const upp = this.sketchUnitsPerPixel(); this.constructionMat.dashSize = upp * 7; this.constructionMat.gapSize = upp * 4; }
      this.opts.onSketchView?.();
    });
  }

  /** Pixel position (relative to the viewport element) of a point on the sketch plane, or null if it is behind the camera. */
  sketchToScreen(u: number, v: number): { x: number; y: number } | null {
    const s = this.sketchEdit;
    if (!s) return null;
    const w = planeToWorld(s.frame as never, u, v);
    const p = new THREE.Vector3(w[0], w[1], w[2]).project(this.camera);
    if (p.z > 1) return null;
    const r = this.dom.getBoundingClientRect();
    return { x: (p.x * 0.5 + 0.5) * r.width, y: (-p.y * 0.5 + 0.5) * r.height };
  }

  /** The sketch-plane point under a pixel (relative to the viewport element): the inverse of `sketchToScreen`. */
  sketchFromScreen(x: number, y: number): { u: number; v: number } | null {
    if (!this.sketchEdit) return null;
    const r = this.dom.getBoundingClientRect();
    const uv = this.planeAt(r.left + x, r.top + y);
    return uv ? { u: uv[0], v: uv[1] } : null;
  }

  /** Plane units per screen pixel at the sketch, for snap tolerances. */
  private sketchUnitsPerPixel(): number {
    const r = this.dom.getBoundingClientRect();
    const a = this.planeAt(r.left + r.width / 2, r.top + r.height / 2);
    const b = this.planeAt(r.left + r.width / 2 + 1, r.top + r.height / 2);
    if (!a || !b) return 0.1;
    return Math.hypot(b[0] - a[0], b[1] - a[1]) || 0.1;
  }

  private emitSketchPointer(type: SketchPointerEvent['type'], e: Pick<PointerEvent, 'clientX' | 'clientY' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey' | 'pointerType'>, cb = this.opts.onSketchPointer): void {
    const uv = this.planeAt(e.clientX, e.clientY);
    if (!uv) return;
    const r = this.dom.getBoundingClientRect();
    cb?.({
      type, u: uv[0], v: uv[1], x: e.clientX - r.left, y: e.clientY - r.top,
      tol: this.sketchUnitsPerPixel() * (e.pointerType === 'touch' ? PICK_RADIUS_TOUCH : PICK_RADIUS),   // a fingertip is wider than a mouse pointer; a pen tip is as exact as one
      grid: this.gridStep(),
      mods: { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey },
      pointerType: e.pointerType === 'touch' || e.pointerType === 'pen' ? e.pointerType : 'mouse',
    });
  }

  private onDouble = (e: MouseEvent): void => {
    if (Date.now() - this.touchDoubleAt < 600) return;   // the double tap below already handled it (a browser that also sends dblclick)
    if (this.sketchEdit) { if (!this.sketchTool) this.emitSketchPointer('click', e as PointerEvent, this.opts.onSketchDouble); return; }
    const face = this.nameAt(this.hit(e.clientX, e.clientY));
    if (face) this.opts.onBodyDouble?.(face);
  };

  /** Opacity of the body: faded while a sketch is open, translucent while a catalog shape is being placed. */
  private bodyFade(): number { return this.sketchEdit ? Viewport.SKETCH_FADE : this.previewFade ?? 1; }
  private previewFade: number | null = null;
  /** Draw the body translucent (0..1) while a shape from the catalog is previewed on it; null puts it back. */
  setPreviewFade(opacity: number | null): void {
    if (this.previewFade === opacity) return;
    this.previewFade = opacity;
    this.applyMeshLook();
    this.requestRender();
  }

  private regionPick: { frame: ViewFrame; move(u: number, v: number | null): void; tap(u: number, v: number): boolean; unoccluded?: boolean } | null = null;
  /** While the Extrude / Revolve editor is open, or at rest over a sketch: the pointer over the sketch's plane is reported in sketch coordinates (`move`, with
   *  v = null off the plane) and a click that is not a drag goes to `tap`, which returns true when it used the click (a region was picked).
   *  `unoccluded`: a point of the plane behind a body counts as off it (the body gets the click). */
  setRegionPicker(hook: { frame: ViewFrame; move(u: number, v: number | null): void; tap(u: number, v: number): boolean; unoccluded?: boolean } | null): void { this.regionPick = hook; }
  private regionPlaneAt(x: number, y: number): [number, number] | null {
    if (!this.regionPick) return null;
    this.raycaster.setFromCamera(this.ndc(x, y), this.camera);
    const o = this.raycaster.ray.origin, d = this.raycaster.ray.direction;
    const uv = rayPlane([o.x, o.y, o.z], [d.x, d.y, d.z], this.regionPick.frame as never);
    const mesh = this.mesh, hidden = uv && this.regionPick.unoccluded && mesh?.visible && planeHidden([o.x, o.y, o.z], [d.x, d.y, d.z], this.regionPick.frame as never, this.raycaster.intersectObject(mesh, false)[0]?.distance ?? null);
    return hidden ? null : uv;
  }

  private placement: PlacementHook | null = null;
  /**
   * Hand the pointer to the catalog: while a hook is set, moving over the canvas calls `move` and a click (no drag) calls `tap`
   * instead of hovering and selecting. Orbiting with the buttons held still works. null gives the pointer back.
   */
  setPlacementHook(hook: PlacementHook | null): void {
    this.placement = hook;
    this.dom.style.cursor = hook ? 'copy' : '';
    if (hook) { this.setHover(null); this.lastHover = null; }
  }
  /** The reference plane (Front / Top / Right) drawn under a screen position, or null (none drawn, or nothing there). */
  refPlaneAt(x: number, y: number): RefPlaneId | null {
    if (!this.containsClient(x, y) || !this.refPlanes.group.visible) return null;
    this.raycaster.setFromCamera(this.ndc(x, y), this.camera);
    return this.refPlanes.pick(this.raycaster);
  }
  /** The datum-plane feature (id) drawn under a screen position, or null. */
  planeFeatureAt(x: number, y: number): string | null {
    return this.containsClient(x, y) && this.layerOn('planes') ? this.pickPlaneFeature(x, y) : null;
  }
  /** Whether a screen position is over the canvas. */
  containsClient(x: number, y: number): boolean {
    const r = this.dom.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }
  /** The ray through a screen position, in model coordinates. */
  rayAt(x: number, y: number): { o: [number, number, number]; d: [number, number, number] } | null {
    if (!this.containsClient(x, y)) return null;
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(this.ndc(x, y), this.camera);
    const { origin: o, direction: d } = this.raycaster.ray;
    return { o: [o.x, o.y, o.z], d: [d.x, d.y, d.z] };
  }
  /** How many model units one screen pixel spans at a point (for snapping distances that stay the same on screen). */
  worldPerPixel(p: number[]): number {
    const r = this.dom.getBoundingClientRect();
    const dist = this.camera.position.distanceTo(new THREE.Vector3(p[0], p[1], p[2]));
    return (2 * dist * Math.tan((this.camera.fov * Math.PI) / 360)) / Math.max(1, r.height);
  }

  private spaceHeld = false;
  private cursorRaf = 0;
  private lastPtr: PointerEvent | null = null;

  /** Space held pans in a sketch (like the middle button), and changes the cursor to a hand. */
  private onSpace = (e: KeyboardEvent): void => {
    if (e.code !== 'Space' || !this.sketchEdit) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const down = e.type === 'keydown';
    if (down === this.spaceHeld) return;
    this.spaceHeld = down;
    this.flushCursor();
  };

  /** Pointer moved, pressed or released over the viewport: once per frame, report the plane position and set the cursor. */
  private onCursorMove = (e: PointerEvent): void => {
    if (!this.sketchEdit) return;
    this.lastPtr = e;
    if (e.type !== 'pointermove') { this.flushCursor(); return; }
    if (this.cursorRaf) return;
    this.cursorRaf = requestAnimationFrame(() => { this.cursorRaf = 0; this.flushCursor(); });
  };

  private flushCursor(): void {
    const e = this.lastPtr, v = this.sketchEdit;
    if (!e || !v) return;
    const uv = this.planeAt(e.clientX, e.clientY);
    if (uv) {
      const r = this.dom.getBoundingClientRect();
      this.opts.onPlaneCursor?.({ u: uv[0], v: uv[1], upp: this.sketchUnitsPerPixel(), grid: this.gridStep(), x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height, touch: e.pointerType === 'touch' });
    }
    const ctx: CursorContext = { tool: this.sketchTool ? 'draw' : 'select', panHeld: this.spaceHeld };
    if (this.modPan?.moved || (e.buttons & 4)) ctx.drag = 'pan';
    else if (this.sketchDrag) ctx.drag = 'drag';
    else if (!this.sketchTool && !this.rubber) {
      const id = this.sketchPick(e.clientX, e.clientY);
      if (id) ctx.hover = (v.sketch.points.find((p) => p.id === id) as { fixed?: boolean } | undefined)?.fixed ? 'locked' : 'point';
    }
    this.dom.style.cursor = cursorFor(ctx);
  }

  private emitRefPlaneHover(id: RefPlaneId | null): void {
    if (id !== this.lastRefHover) { this.lastRefHover = id; this.opts.onRefPlaneHover?.(id); }
  }

  private onLeave = (e?: PointerEvent): void => {
    if (e?.pointerType === 'touch' || e?.pointerType === 'pen') return;   // a finger lifting, or the pen rising out of hover range, is no "pointer left": the shape in progress and its fields stay
    this.hoverPending = null;
    if (this.lastHover !== null) { this.lastHover = null; this.opts.onHover(null); }   // the pointer left: no face or edge is under it any more, so its amber tint goes
    this.setHover(null);
    this.emitRefPlaneHover(null);
    this.opts.onPlaneCursor?.(null);
    this.opts.onHoverPoint?.(null);
    this.placement?.leave?.();
    if (this.sketchEdit && this.sketchTool) this.opts.onSketchPointer?.({ type: 'leave', u: 0, v: 0, x: 0, y: 0, tol: 0, grid: 0, mods: { shift: false, ctrl: false, alt: false } });
  };

  /** How far the camera is from looking straight at the sketch plane, in degrees; null outside a sketch. */
  sketchLookAngle(): number | null {
    const v = this.sketchEdit;
    if (!v) return null;
    const sight = this.controls.target.clone().sub(this.camera.position);
    return lookAngleDeg([sight.x, sight.y, sight.z], v.frame.z as number[]);
  }

  /** Whether all of the sketch's points (the fixed origin aside) are inside the view now; null outside a sketch or when it has none. */
  sketchFullyVisible(): boolean | null {
    const v = this.sketchEdit;
    if (!v) return null;
    const pts = sketchFitParts(v.sketch, v.frame as never).points.filter((p) => !p.fixed);
    if (!pts.length) return null;
    this.camera.updateMatrixWorld();
    const ndc = sketchPointWorld(pts, v.frame as never).map((p) => { const q = new THREE.Vector3(...p.xyz).project(this.camera); return [q.x, q.y, q.z]; });
    return pointsInView(ndc);
  }

  /** Point the camera normal to the sketch plane, looking at its centre; with `fit` also at a distance that frames the whole sketch (as Fit does in a sketch). With `keepUp` (a sketch just started) the screen keeps the up direction it had, projected into the plane, instead of the sketch's own Y. */
  orientToSketch(fit = false, keepUp = false): void {
    const v = this.sketchEdit;
    if (!v) return;
    const pts = v.sketch.points;
    const c = new THREE.Vector3();
    if (pts.length) {
      const world = sketchPointWorld(pts, v.frame as never);
      for (const p of world) c.add(new THREE.Vector3(...p.xyz));
      c.divideScalar(world.length);
    } else {
      c.set(v.frame.o[0], v.frame.o[1], v.frame.o[2]);
    }
    const z = new THREE.Vector3(v.frame.z[0], v.frame.z[1], v.frame.z[2]).normalize();
    // an empty sketch (just the origin) on a part: look at the part's middle, projected onto the sketch plane
    if (pts.length <= 1 && this.mesh) {
      const g = this.mesh.geometry;
      g.computeBoundingBox();
      if (g.boundingBox) {
        const bc = g.boundingBox.getCenter(new THREE.Vector3());
        const o = new THREE.Vector3(v.frame.o[0], v.frame.o[1], v.frame.o[2]);
        c.copy(bc).sub(z.clone().multiplyScalar(bc.clone().sub(o).dot(z)));
      }
    }
    const dist = this.camera.position.distanceTo(this.controls.target) || this.radius() * 3;
    this.controls.target.copy(c);
    // always from the plane's +normal side, with or without a body (see lookNormalPose)
    const before = keepUp ? new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion) : null;
    const pose = lookNormalPose(v.frame as never, [c.x, c.y, c.z], dist, before ? [before.x, before.y, before.z] : undefined);
    this.camera.up.set(...pose.up);
    this.camera.position.set(...pose.position);
    this.camera.lookAt(c);
    this.controls.update();
    if (fit) this.fit();
    this.rebuildSketchGrid();
    this.requestRender();
  }

  private clearSketchOverlay(): void {
    if (!this.sketchOverlay) return;
    this.scene.remove(this.sketchOverlay);
    this.sketchOverlay.traverse((o) => {
      if (o instanceof THREE.Points || o instanceof THREE.LineSegments) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    this.sketchOverlay = null;
  }

  private layers: Record<string, boolean> = { issues: false };
  /** Show or hide a display layer (sketches, curves, planes, axes, edges). */
  setLayerVisible(layer: string, on: boolean): void {
    this.layers[layer] = on;
    if (layer === 'edges') this.applyMeshLook();
    if (layer === 'tangent') this.applyTangentEdges();
    if (layer === 'sketches') { if (this.sketchLines) this.sketchLines.visible = on; if (this.sketchQuiet) this.sketchQuiet.visible = on; }
    if (layer === 'curves' && this.curveLines) this.curveLines.visible = on;
    if (layer === 'planes' && this.planeLines) this.planeLines.visible = on;
    if (layer === 'axes' && this.axisLines) this.axisLines.visible = on;
    if (layer === 'grid' && this.groundGrid) { this.groundGrid.visible = on; if (on) this.buildGroundGrid(this.box); }
    if (layer === 'dimensions' && this.dimGroup) this.dimGroup.visible = on;
    if (layer === 'threads' && this.threadGroup) this.threadGroup.visible = on;
    if (layer === 'issues') for (const m of this.issueMeshes) m.visible = on;
    this.requestRender();
  }

  /** Studio render hides the construction clutter (sketch outlines, curves, planes, axes) unless a sketch is being edited. */
  private studioClutter(layer: string): boolean {
    return this.studioOn && !this.studioOff && !this.sketchEdit && (layer === 'sketches' || layer === 'curves' || layer === 'planes' || layer === 'axes');
  }
  private layerOn(layer: string): boolean { return this.layers[layer] !== false && !this.studioClutter(layer); }
  /** Re-apply the visibility of every layer (after Studio render is switched). */
  private applyLayerVisibility(): void {
    if (this.sketchLines) this.sketchLines.visible = this.layerOn('sketches');
    if (this.sketchQuiet) this.sketchQuiet.visible = this.layerOn('sketches');
    if (this.curveLines) this.curveLines.visible = this.layerOn('curves');
    if (this.planeLines) this.planeLines.visible = this.layerOn('planes');
    if (this.axisLines) this.axisLines.visible = this.layerOn('axes');
    if (this.groundGrid) (this.groundGrid.material as THREE.LineBasicMaterial).opacity = this.studioOn && !this.studioOff ? 0.07 : 0.35;
  }

  /** The visible edge lines leave out the tangent edges when that layer is off; the faint hidden lines of a wireframe keep every edge. */
  private applyTangentEdges(): void {
    if (this.edgeLines && this.edgeGeoAll) this.edgeLines.geometry = !this.layerOn('tangent') && this.edgeGeoCrease ? this.edgeGeoCrease : this.edgeGeoAll;
  }

  /** A ground grid under the part (at the part's lowest y), in the 3D view: fine lines, stronger every fifth, the step a
   *  round number that gives about twenty cells across the part. */
  private disposeGroundGrid(): void {
    if (!this.groundGrid) return;
    this.scene.remove(this.groundGrid);
    this.groundGrid.geometry.dispose();
    (this.groundGrid.material as THREE.Material).dispose();
    this.groundGrid = null;
  }
  /** The user's ground-grid spacing in millimetres (0 = automatic: it follows the zoom). */
  private groundBase = 0;
  private groundKey = '';
  private groundRefreshPending = false;
  setGroundGridSpacing(mm: number): void { const v = Number.isFinite(mm) && mm > 0 ? mm : 0; if (v === this.groundBase) return; this.groundBase = v; this.groundKey = ''; this.buildGroundGrid(this.box); this.requestRender(); }
  /** Camera moved: the ground grid follows the zoom (lines 8 to 80 px apart) and the view, at most once per frame, and only when its lines would change. */
  private scheduleGroundRefresh(): void {
    if (this.groundRefreshPending || !this.groundGrid || this.sketchEdit || !this.layerOn('grid')) return;
    this.groundRefreshPending = true;
    requestAnimationFrame(() => { this.groundRefreshPending = false; if (this.groundGrid && !this.sketchEdit) this.buildGroundGrid(this.box); });
  }
  private buildGroundGrid(box: { min: number[]; max: number[] } | null, force = false): void {
    const gp = groundPlane(this.upAxis, box);
    const level = gp.level;
    // the zoom decides the spacing and the view decides how far the lines run: the grid fills the screen and never ends inside it
    const tgt = this.controls.target;
    const t3 = [tgt.x, tgt.y, tgt.z];
    const centre = [t3[gp.ax], t3[gp.bx]];
    const upp = this.worldPerPixel(t3);
    const spec = adaptiveGrid(upp, this.groundBase);
    const step = spec.minor;
    const w = Math.max(1, this.dom.clientWidth || this.host.clientWidth), h = Math.max(1, this.dom.clientHeight || this.host.clientHeight);
    const reach = Math.max(w, h) * upp * 1.6;   // a looking-down view needs about its screen; an oblique one sees farther along the ground
    const half = Math.max(reach, gp.size * 1.2);
    const n = Math.min(160, Math.ceil(half / step));
    const major = spec.major;
    const ox = Math.round(centre[0] / major) * major;
    const oz = Math.round(centre[1] / major) * major;
    const key = [step, n, ox, oz, level, this.upAxis].join('|');
    if (!force && this.groundGrid && key === this.groundKey) return;
    this.groundKey = key;
    this.disposeGroundGrid();
    const pos: number[] = [];
    const col: number[] = [];
    const css = getComputedStyle(this.host);
    const minor = new THREE.Color(css.getPropertyValue('--line').trim() || '#aab2bd');
    const majorC = new THREE.Color(css.getPropertyValue('--text-2').trim() || '#7a8591');
    const y = level;
    for (let i = -n; i <= n; i++) {
      const c = Math.abs(Math.round((ox + i * step) / step)) % spec.majorEvery === 0 ? majorC : minor;
      const x = ox + i * step;
      const z = oz + i * step;
      const seg = [x, oz - n * step, x, oz + n * step, ox - n * step, z, ox + n * step, z];
      for (let k = 0; k < 4; k++) { const v: number[] = [0, 0, 0]; v[gp.ax] = seg[k * 2]; v[gp.bx] = seg[k * 2 + 1]; v[(3 - gp.ax - gp.bx)] = y; pos.push(v[0], v[1], v[2]); }
      for (let k = 0; k < 4; k++) col.push(c.r, c.g, c.b);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
    const grid = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: this.studioOn && !this.studioOff ? 0.07 : 0.35 }));
    grid.userData.pickable = false;
    grid.visible = this.layerOn('grid');
    this.scene.add(grid);
    this.groundGrid = grid;
  }

  /** Flatten polylines to a segment soup (pairs of xyz) for one LineSegments. */
  private segmentsOf(polys: Polyline[]): Float32Array {
    let n = 0;
    for (const p of polys) n += Math.max(0, p.length - 1) * 2 * 3;
    const out = new Float32Array(n);
    let i = 0;
    for (const p of polys) {
      for (let k = 0; k + 1 < p.length; k++) {
        out[i++] = p[k][0]; out[i++] = p[k][1]; out[i++] = p[k][2];
        out[i++] = p[k + 1][0]; out[i++] = p[k + 1][1]; out[i++] = p[k + 1][2];
      }
    }
    return out;
  }

  private addLayerLines(polys: Polyline[], color: number, visible: boolean): THREE.LineSegments | null {
    const seg = this.segmentsOf(polys);
    if (!seg.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(seg, 3));
    const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color }));
    lines.visible = visible;
    lines.userData.pickable = false;
    this.scene.add(lines);
    return lines;
  }

  /** Sketch lines a couple of pixels wide, drawn over the body (WebGL's own lines are one pixel and vanish on a light background). */
  private fatSketchLines(seg: Float32Array, color: number, width: number): LineSegments2 {
    const geo = new LineSegmentsGeometry();
    geo.setPositions(seg);
    const mat = new LineMaterial({ color, linewidth: width, worldUnits: false, depthTest: false, transparent: true });
    mat.resolution.set(Math.max(1, this.host.clientWidth), Math.max(1, this.host.clientHeight));
    this.fatMaterials.push(mat);
    const lines = new LineSegments2(geo, mat);
    lines.userData.pickable = false;
    return lines;
  }

  /** Lines a few pixels wide (WebGL's own lines are always one pixel), drawn in front of the coplanar surface they lie on. */
  private addFatLines(polys: Polyline[], color: number, width: number, visible: boolean, opacity = 1): LineSegments2 | null {
    const seg = this.segmentsOf(polys);
    if (!seg.length) return null;
    const geo = new LineSegmentsGeometry();
    geo.setPositions(seg);
    const mat = new LineMaterial({ color, linewidth: width, worldUnits: false });
    mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -2;
    if (opacity < 1) { mat.transparent = true; mat.opacity = opacity; }
    mat.resolution.set(Math.max(1, this.host.clientWidth), Math.max(1, this.host.clientHeight));
    this.fatMaterials.push(mat);
    const lines = new LineSegments2(geo, mat);
    lines.visible = visible;
    lines.userData.pickable = false;
    lines.renderOrder = 3;
    this.scene.add(lines);
    return lines;
  }

  /** The Plane feature being edited or selected: drawn as a translucent sheet with a bright outline, even when the planes layer is off. */
  setActivePlane(id: string | null): void {
    if (id === this.activePlaneId) return;
    this.activePlaneId = id;
    this.buildActivePlane();
  }
  private disposeActivePlane(): void {
    const g = this.activePlaneObj;
    if (!g) return;
    this.scene.remove(g);
    g.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); (m.material as THREE.Material | undefined)?.dispose?.(); });
    this.activePlaneObj = null;
  }
  private buildActivePlane(): void {
    this.disposeActivePlane();
    const q = this.activePlaneId ? this.planeQuads.find((p) => p.id === this.activePlaneId) : undefined;
    this.requestRender();
    if (!q || q.quad.length < 4) return;
    const g = planeSheet(q.quad, 0x4aa3ff, 0.22, false);
    this.scene.add(g);
    this.activePlaneObj = g;
  }

  private readonly hoverPlane: HoverPlane = new HoverPlane(() => this.scene, (std) => this.drawHoverStd(std), (id) => hoverQuad(this.lastBody?.planes, id, this.lastScale));
  private drawHoverStd(std: RefPlaneId | null): void {
    const [show, hot, labels] = this.lastRefPlanes ?? [[], null, {}];
    if (!this.refPlanes.group.parent) this.scene.add(this.refPlanes.group);
    this.refPlanes.set(this.box ? this.radius() * 1.4 : 60, show, std ?? hot, labels);
  }
  setHoverPlane(ref: HoverPlaneRef | null): void { this.hoverPlane.set(ref); this.requestRender(); }   // a plane list points at a plane (null: it stopped)
  hoverPlaneState(): { std: RefPlaneId | null; sheet: boolean; layerPlanes: boolean } { return { std: this.hoverPlane.std, sheet: !!this.hoverPlane.obj, layerPlanes: this.layerOn('planes') }; }   // test hook
  private clearLayers(): void {
    this.fatMaterials = [];
    for (const o of [this.sketchLines, this.sketchQuiet, this.curveLines, this.planeLines, this.axisLines]) {
      if (!o) continue;
      this.scene.remove(o);
      o.geometry.dispose();
      this.retire(o.material as THREE.Material);
    }
    this.sketchLines = this.sketchQuiet = this.curveLines = this.planeLines = this.axisLines = null;
    this.planeQuads = [];
    this.disposeActivePlane();
    if (this.dimGroup) {
      this.scene.remove(this.dimGroup);
      this.dimGroup.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as (THREE.Material & { map?: THREE.Texture | null }) | undefined;
        mat?.map?.dispose?.(); mat?.dispose?.();
      });
      this.dimGroup = null;
    }
  }

  /** Show the document's reference meshes (an imported STL): shaded, placed by a matrix, optionally translucent or with edges. They are not part of the body: no picking, no section. */
  setMeshes(list: readonly MeshView[]): void {
    if (this.refMeshes.set(list)) this.requestRender();
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const m of list) if (m.box) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], m.box.min[i]); hi[i] = Math.max(hi[i], m.box.max[i]); }
    this.meshFrame = list.some((m) => m.box) ? { min: lo, max: hi } : null;
  }
  /** World box of the reference meshes: Fit frames them with the body (a part with only a mesh has no body box). */
  private meshFrame: { min: number[]; max: number[] } | null = null;
  private framing(): { min: number[]; max: number[] } | null {
    const b = this.box, m = this.meshFrame;
    if (!m) return b;
    if (!b) return m;
    return { min: b.min.map((v, i) => Math.min(v, m.min[i])), max: b.max.map((v, i) => Math.max(v, m.max[i])) };
  }

  /** Matrix-only drawing of a motion pose (docs: a study asks for a pose per frame; building the mesh again for each costs far more than the GPU). `rest` is the body
   *  with its components at their assembled places; `pose` the rigid motion of each pose key (`keyOf` names the key that moves a face or an edge). The first call (or a new
   *  `rest`) builds the body once with a part index on every vertex and edge segment; every later call with the same `rest` only writes the matrices. Returns false when the
   *  body cannot be drawn so (transparent or textured bodies): the caller then draws the posed body with setBody. Picking and the section see the rest pose until setBody is called. */
  setPosed(rest: ViewBody, pose: ReadonlyMap<string, Rig>, keyOf: (name: string) => string | null): boolean {
    const pd = this.poseDraw;
    if (pd && pd.rest === rest && this.lastBody === rest) { pd.pose = pose; pd.tex.set(pose, pd.comps); this.requestRender(); return true; }
    this.poseWant = { rest, pose, keyOf };
    this.setBody(rest);
    this.poseWant = null;
    return this.poseDraw !== null;
  }
  /** True while the drawn body is a rest body moved by matrices (setPosed). endPosed: the pose is over, or showing that body again draws it posed. */
  get posedDraw(): boolean { return this.poseDraw !== null; } endPosed(): void { this.poseDraw = null; }
  private poseWant: { rest: ViewBody; pose: ReadonlyMap<string, Rig>; keyOf: (name: string) => string | null } | null = null;
  private poseDraw: { rest: ViewBody; tex: PoseTexture; comps: string[]; pose: ReadonlyMap<string, Rig>; keyOf: (name: string) => string | null } | null = null;

  /** Show a body, or clear the scene when body is null (empty or failed document). */
  setBody(body: ViewBody | null): void {
    // a rebuild of the rest body (a look or a body-view change) draws it posed again
    const pw = this.poseWant ?? (this.poseDraw && body === this.poseDraw.rest ? { rest: body, pose: this.poseDraw.pose, keyOf: this.poseDraw.keyOf } : null);
    this.poseDraw = null;
    this.lastBody = body;
    this.clearBody();
    if (!body) { this.buildGroundGrid(null); this.applySection(); this.analysis.clearLegend(); this.requestRender(); return; }
    this.buildGroundGrid(body.box ?? null);
    this.buildThreads();
    if (body.box && body.mesh.triFace.length > 0) {
      this.dimGroup = buildBoxDimensions(body.box, this.upAxis);
      if (this.dimGroup) { this.dimGroup.visible = this.layers.dimensions === true; this.scene.add(this.dimGroup); }
    }

    // Display layers first: they draw even when the mesh is empty (sketch-only docs).
    const diag = body.box
      ? Math.hypot(body.box.max[0] - body.box.min[0], body.box.max[1] - body.box.min[1], body.box.max[2] - body.box.min[2])
      : 0;
    const scale = diag > 0 ? diag * 0.25 : 25;
    const shown = <T extends { id: string }>(xs: T[] | undefined): T[] => (xs ?? []).filter((x) => !this.hiddenIds.has(x.id));
    this.sketchItems = shown(body.sketches) as never;
    if (body.sketches?.length) {
      const all = sketchPolylines(shown(body.sketches) as never);
      const polys = all.filter((s) => !this.consumedSketches.has(s.id)).flatMap((s) => s.polylines);
      const quiet = all.filter((s) => this.consumedSketches.has(s.id)).flatMap((s) => s.polylines);
      this.sketchLines = this.addFatLines(polys, 0xe8730c, 2.6, this.layerOn('sketches'));
      this.sketchQuiet = this.addFatLines(quiet, 0xe8730c, 1.5, this.layerOn('sketches'), 0.6);
    }
    if (body.curves?.length) {
      const polys = curvePolylines(shown(body.curves) as never).flatMap((c) => c.polylines);
      this.curveLines = this.addFatLines(polys, 0x1f8f86, 2.2, this.layerOn('curves'));
    }
    if (body.planes?.length) {
      const outlines = planeOutlines(shown(body.planes) as never, scale);
      this.planeQuads = outlines.map((q) => ({ id: q.id, quad: q.quad as number[][] }));
      this.buildActivePlane();
      const quads = outlines.map((q) => q.quad);
      this.planeLines = this.addLayerLines(quads, 0x6f7f99, this.layerOn('planes'));
      const axes = axisLines(body.planes as never, scale * 0.4);
      this.axisLines = this.addLayerLines(axes, 0x2d3a4a, this.layerOn('axes'));
    }

    // The solid (unless hidden) and the surface bodies not hidden, as one mesh: picking and highlights then treat them alike.
    const solidMesh = this.hiddenIds.size ? withoutOwned(body.mesh, body.edges, this.hiddenIds, this.ownerFn) : { mesh: body.mesh, edges: body.edges };
    const solidShown = !this.bodyHidden && solidMesh.mesh.triFace.length > 0;
    const surfaces = (body.surfaces ?? []).filter((x) => !this.hiddenIds.has(x.id) && x.mesh.triFace.length > 0);
    this.lastScale = scale;
    const merged0 = mergeBodies(solidShown ? solidMesh : null, surfaces);
    const hid = hiddenSets(this.bodyView);
    const merged = hid.faces.size ? { ...merged0, ...withoutFaces(merged0.mesh, merged0.edges, hid.faces, hid.edges) } : merged0;
    const tb = separateBodies(this.bodyView);
    if (body.mesh.triFace.length > 0 || body.surfaces?.length) {
      // Fit frames what is drawn: bodies the document hides (a file's ground strip, a helper body) must not stretch the view
      const anyHidden = hid.faces.size > 0 || this.hiddenIds.size > 0;
      this.box = (anyHidden && positionsBox(merged.mesh.positions)) || mergedBox(body.box, body.mesh.triFace.length > 0, body.surfaces ?? []);
    }
    if (merged.mesh.triFace.length === 0) { this.setFeatureHover(this.featureHoverIds, this.featureHoverSolid); this.setSelectedSketch(this.selectedSketchId); this.requestRender(); return; }
    const g = groupByFace(merged.mesh, tb.keys.length ? (n) => tb.rank.get(n) ?? 0 : undefined);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(g.positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(g.normals, 3)); // kernel normals, not recomputed
    this.surfaceFaces = merged.surfaceFaces;
    geo.setAttribute('aSurf', new THREE.BufferAttribute(new Float32Array((g.positions.length / 3) * 2).fill(-1), 2));
    this.grouped = g;
    this.faceLooks(geo);
    this.tintsFresh = geo;   // the first applyMeshLook below need not paint the same colours again
    const bodyMat = makeBodyMaterial(this.shownLook(), this.bodyFade(), this.baseTints !== null);
    this.analysis.install(bodyMat);
    this.knurls.install(bodyMat);
    installLook(bodyMat, bodyMat.userData.lookU as LookUniforms);   // last: it chains the hooks above
    let posed: { tex: PoseTexture; comps: string[]; segIds: Float32Array; creaseIds: () => Float32Array } | null = null;
    if (pw && !tb.keys.length) {
      const vp = vertexPartIds(g.ranges, g.positions.length / 3, pw.keyOf);
      geo.setAttribute('aPart', new THREE.BufferAttribute(vp.ids, 1));
      const segIds = segmentPartIds(merged.edges, vp.comps, pw.keyOf);
      posed = { tex: new PoseTexture(vp.comps.length), comps: vp.comps, segIds, creaseIds: () => segmentPartIds(visibleEdges(merged.edges, false), vp.comps, pw.keyOf) };
      installPose(bodyMat, posed.tex);
    }
    geo.computeBoundingBox();
    // the sphere for culling and picking from the box (three would read every vertex again for it on the first frame)
    if (geo.boundingBox) geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
    if (geo.boundingBox) {   // the grain runs along the longest side unless the look names an axis
      const sz = geo.boundingBox.getSize(new THREE.Vector3());
      bodyMat.userData.longAxis = sz.x >= sz.y && sz.x >= sz.z ? 'x' : sz.y >= sz.z ? 'y' : 'z';
      applyBodyLook(bodyMat, this.shownLook(), this.bodyFade(), this.baseTints !== null);
    }
    this.analysis.hideExact();
    this.analysis.reset();
    this.exactCurv = null;   // the exact curvature belongs to the body that was on screen; the app asks again for the new one
    this.mesh = new THREE.Mesh(geo, bodyMat);
    if (posed) this.mesh.frustumCulled = false;   // the parts move out of the box they were measured in
    this.rawNormals = null;
    this.applyStudioNormals();
    this.scene.add(this.mesh);
    const hullGeo = this.buildGlass(geo, g, tb);
    this.hull = new THREE.Mesh(hullGeo, makeHullMaterial());
    this.hull.raycast = () => { /* an outline is never picked */ };
    this.hull.userData.pickable = false;
    this.hull.renderOrder = -2;
    if (posed) installHullPose(this.hull.material as THREE.ShaderMaterial, posed.tex);
    if (posed) this.hull.frustumCulled = false;
    this.hullSize();
    this.scene.add(this.hull);

    const seg = edgeSegments(merged.edges);
    if (seg.length) {
      const eg = new LineSegmentsGeometry();
      eg.setPositions(seg);
      if (posed) eg.setAttribute('aPart', new THREE.InstancedBufferAttribute(posed.segIds, 1));
      this.edgeGeoAll = eg;
      const creased = edgeSegments(visibleEdges(merged.edges, false));
      this.edgeGeoCrease = creased.length && creased.length < seg.length ? (() => { const g2 = new LineSegmentsGeometry(); g2.setPositions(creased); if (posed) g2.setAttribute('aPart', new THREE.InstancedBufferAttribute(posed.creaseIds(), 1)); return g2; })() : null;
      const px = edgePixels(this.edgeWidth), size = new THREE.Vector2(Math.max(1, this.host.clientWidth), Math.max(1, this.host.clientHeight));
      const em = new LineMaterial({ color: 0x2b3542, linewidth: px, worldUnits: false });
      const hm = new LineMaterial({ color: 0x2b3542, linewidth: px, worldUnits: false, depthTest: false, transparent: true, opacity: HIDDEN_EDGE_OPACITY });
      em.resolution.copy(size); hm.resolution.copy(size);
      if (posed) { installLinePose(em, posed.tex); installLinePose(hm, posed.tex); }
      this.edgeMats = [em, hm];
      this.edgeLines = new LineSegments2(eg, em);
      this.edgeLines.userData.pickable = false;
      this.scene.add(this.edgeLines);
      this.hiddenEdgeLines = new LineSegments2(eg, hm);
      this.hiddenEdgeLines.userData.pickable = false;
      if (posed) { this.edgeLines.frustumCulled = false; this.hiddenEdgeLines.frustumCulled = false; }
      this.hiddenEdgeLines.renderOrder = -1;
      this.scene.add(this.hiddenEdgeLines);
    }
    this.applyTangentEdges();
    this.grouped = g;
    if (posed && pw) { posed.tex.set(pw.pose, posed.comps); this.poseDraw = { rest: pw.rest, tex: posed.tex, comps: posed.comps, pose: pw.pose, keyOf: pw.keyOf }; }
    this.edges = merged.edges;
    this.combLines = [...merged.edges.map((e) => e.pts), ...(body.sketches?.length ? sketchPolylines(shown(body.sketches) as never).flatMap((x) => x.polylines) : [])];
    this.buildIssueMeshes();
    this.setFeatureHover(this.featureHoverIds, this.featureHoverSolid);
    this.setSelectedSketch(this.selectedSketchId);
    this.applySection();   // it applies the mesh look as well
    // the camera is framed once per document (load, new part, first body); edits, drags, previews and undo keep the user's view
    // the reference planes are sized from the body, so a new body (an imported part, a much bigger edit) resizes them
    if (this.lastRefPlanes) this.setRefPlanes(...this.lastRefPlanes);
    if (this.needFit && !this.keepView && !this.holdView && this.previewFade === null && !this.triball.active && this.edges.length > 0) { this.fit(); this.needFit = false; }
  }

  private keepView = false; private holdView = false;
  /** True until a body has been framed; `requestFit()` asks for the next body to be framed (a document was loaded or started). */
  private needFit = true;
  requestFit(): void { this.needFit = true; }
  get awaitingFit(): boolean { return this.needFit; }   // nothing framed yet, so the camera is not a view worth keeping
  /** While true a new body does not re-fit the camera (the catalog keeps the view still while shapes are placed on a part). */
  setHoldView(on: boolean): void { this.holdView = on; }
  /** names of the faces and edges that belong to surface bodies (tinted) */
  private surfaceFaces = new Set<string>();

  /** Per-body appearance (colour, opacity, finish) and visibility. A body is a connected set of faces under a stable key; `looks` are keyed
   *  by it. Hidden bodies are left out of the drawing and of picking (nothing is rebuilt in the kernel); bodies below full opacity are drawn
   *  in a transparent pass, farthest first, without writing depth; a click on one below PICK_OPACITY means the body behind it. */
  setBodyView(spec: BodyViewSpec, rebuild = true): void {
    const bare = (v: BodyViewSpec): string => JSON.stringify({ ...v, knurls: undefined });   // cosmetic knurls are uniforms: a change of them alone rebuilds nothing
    // the spec of a 950-body part stringifies to megabytes: the one on screen is kept stringified (it is a copy nobody else changes)
    const now = bare(spec), same = now === (this.bodyViewBare ??= bare(this.bodyView));
    this.bodyView = { bodies: spec.bodies.map((b) => ({ ...b })), looks: { ...spec.looks }, hidden: [...spec.hidden], ...(spec.faces ? { faces: { ...spec.faces } } : {}), ...(spec.knurls?.length ? { knurls: spec.knurls } : {}) };
    this.bodyViewBare = now;
    if (this.knurls.set(spec.knurls ?? [])) this.requestRender();   // the shader reads them from uniforms: no rebuild
    this.faceLookMap = new Map();
    for (const b of spec.bodies) {
      const l = spec.looks[b.key];
      if (!looksTinted(l)) continue;
      const fp = lookMaterial(l);
      for (const f of b.faces) this.faceLookMap.set(f, { color: l.color ?? null, roughness: fp.roughness, metalness: fp.metalness });
    }
    for (const [f, l] of Object.entries(spec.faces ?? {})) {
      if (!looksTinted(l)) continue;
      const fp = lookMaterial(l), prev = this.faceLookMap.get(f);
      this.faceLookMap.set(f, { color: l.color ?? prev?.color ?? null, roughness: fp.roughness ?? prev?.roughness ?? null, metalness: fp.metalness ?? prev?.metalness ?? null });
    }
    if (same || !rebuild || !this.lastBody) return;
    this.setBody(this.lastBody);
  }

  /** Transparent bodies: one mesh each over its contiguous range of the shared vertex buffer. Returns the geometry the silhouette hull uses. */
  private buildGlass(geo: THREE.BufferGeometry, g: Grouped, tb: { keys: string[]; own: number; rank: Map<string, number> }): THREE.BufferGeometry {
    this.glass = []; this.own = []; this.glassSortedFor = null;
    this.glassFaces = new Set([...tb.rank].filter(([, r]) => r > tb.own).map(([f]) => f));
    this.ownEnd = this.opaqueEnd = g.positions.length / 3;
    if (!tb.keys.length) return geo;
    const share = (start: number, count: number): THREE.BufferGeometry => {
      const x = new THREE.BufferGeometry();
      x.setAttribute('position', geo.getAttribute('position')); x.setAttribute('normal', geo.getAttribute('normal'));
      x.setDrawRange(start, count);
      const sp = rangeSphere(g.positions, start, count);   // the sphere of this range, not of the whole buffer: the body is culled on its own
      x.boundingSphere = new THREE.Sphere(new THREE.Vector3(...sp.centre), sp.radius);
      return x;
    };
    const ext = tb.keys.map(() => ({ start: Infinity, end: 0 }));
    let opaque = 0;
    for (const r of g.ranges) {
      const k = (tb.rank.get(r.name) ?? 0) - 1;
      if (k < 0) { opaque = Math.max(opaque, r.start + r.count); continue; }
      ext[k].start = Math.min(ext[k].start, r.start); ext[k].end = Math.max(ext[k].end, r.start + r.count);
    }
    geo.setDrawRange(0, opaque);   // the opaque mesh draws and picks only its own part of the buffer
    this.opaqueEnd = opaque;
    this.ownEnd = tb.keys.slice(0, tb.own).reduce((m, _, k) => (isFinite(ext[k].start) ? Math.max(m, ext[k].end) : m), opaque);
    tb.keys.forEach((key, k) => {
      if (!isFinite(ext[k].start)) return;
      if (k < tb.own) {   // a texture or clear coat: the body's own mesh, drawn with the look shader like the shared one
        const mat = makeBodyMaterial(this.shownLook(), this.bodyFade(), false);
        this.knurls.install(mat);
        installLook(mat, mat.userData.lookU as LookUniforms);
        const mesh = new THREE.Mesh(share(ext[k].start, ext[k].end - ext[k].start), mat);
        mesh.userData.bodyKey = key;
        this.scene.add(mesh);
        this.own.push({ mesh, key });
        return;
      }
      const look = this.bodyView.looks[key];
      const op = lookOpacity(look), gl = lookMaterial(look), glassFp = finishParams('glass'), fp = { roughness: gl.roughness ?? glassFp.roughness, metalness: gl.metalness ?? glassFp.metalness };
      const mat = new THREE.MeshStandardMaterial({ color: look?.color ?? '#9fb4c4', roughness: fp.roughness, metalness: fp.metalness * this.metalScale, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      const count = ext[k].end - ext[k].start;
      const gg = share(ext[k].start, count);
      // an index of its own, re-sorted back to front when the camera moves: depth writes are off, so the order of the triangles is the order of the blend
      const index = new Uint32Array(Math.floor(count / 3) * 3);
      for (let i = 0; i < index.length; i++) index[i] = ext[k].start + i;
      gg.setIndex(new THREE.BufferAttribute(index, 1));
      gg.setDrawRange(0, Infinity);
      const mesh = new THREE.Mesh(gg, mat);
      mesh.userData.bodyOpacity = op;
      mesh.userData.bodyKey = key;
      this.scene.add(mesh);
      const c = rangeCentre(g.positions, ext[k].start, ext[k].end - ext[k].start);
      this.glass.push({ mesh, key, opacity: op, centre: new THREE.Vector3(c[0], c[1], c[2]), tris: triangleCentroids(g.positions, ext[k].start, count), index, start: ext[k].start });
    });
    this.applyGlassStyle();
    this.applyOwnBodies();
    return share(0, this.ownEnd);   // the outline hull covers the opaque bodies (the textured ones too) only: a clear body has no outline over what is behind it
  }

  /** The look of a body that has a mesh of its own: the part's appearance with the body's colour, finish, clear coat and texture over it. */
  private ownLook(key: string): BodyLook {
    const base = this.shownLook(), l = this.bodyView.looks[key];
    if (this.lightPreset === 'technical') return base;   // technical paints every face matte white
    const m = lookMaterial(l), a = base.appearance;
    const pbr = { ...(a.pbr ?? {}), ...(m.roughness !== null ? { roughness: m.roughness } : {}), ...(m.metalness !== null ? { metalness: m.metalness } : {}), ...(l?.clearcoat !== undefined ? { clearcoat: l.clearcoat } : {}) };
    const { texture: _t, ...rest } = a;
    return { ...base, appearance: { ...rest, color: l?.color ?? a.color, ...(Object.keys(pbr).length ? { pbr } : {}), ...(l?.texture ? { texture: l.texture } : {}) } };
  }
  /** Dress the own meshes with the current look, or fold them back into the shared mesh where that mesh has to draw everything (a section view or a surface analysis). */
  private applyOwnBodies(): void {
    if (!this.own.length) return;
    const fold = this.sectionView.active || this.analysisOpts.mode !== 'off';
    if (this.mesh) this.mesh.geometry.setDrawRange(0, fold ? this.ownEnd : this.opaqueEnd);
    const axis = (this.mesh?.material as THREE.Material | undefined)?.userData.longAxis;
    for (const o of this.own) {
      o.mesh.visible = !fold;
      const mat = o.mesh.material as THREE.MeshStandardMaterial;
      if (axis) mat.userData.longAxis = axis;
      applyBodyLook(mat, this.ownLook(o.key), this.bodyFade(), false);
    }
  }

  /** The transparent bodies follow the display style: shaded and ghost draw them (ghost caps the opacity), hidden-line paints them white, wireframe not at all. */
  private applyGlassStyle(): void {
    const f = styleSpec(this.look.style).faces;
    this.glassSortedFor = null;
    for (const gl of this.glass) {
      const m = gl.mesh.material as THREE.MeshStandardMaterial;
      gl.mesh.visible = f === 'shaded' || f === 'translucent' || f === 'white';
      m.opacity = f === 'translucent' ? Math.min(gl.opacity, this.look.ghostOpacity) : gl.opacity * Math.min(1, this.bodyFade());
      if (f === 'white') { m.color.set(0xffffff); m.emissive.set(0xffffff); m.emissiveIntensity = 0.55; }
      else { m.color.set(this.bodyView.looks[gl.key]?.color ?? '#9fb4c4'); m.emissive.set(0x000000); }
      m.needsUpdate = true;
    }
  }

  /** Draw order of the transparent bodies: farthest from the camera first (renderOrder; depth writes are off), and inside each body its triangles
   *  farthest first (an index re-sorted when the camera has moved), so a body that is not convex, or that holds another one, blends correctly. */
  private sortGlass(): void {
    if (!this.glass.length) return;
    const cam = this.camera.position;
    if (this.glass.length > 1) {
      const order = backToFront(this.glass.map((gl) => [gl.centre.x, gl.centre.y, gl.centre.z] as const), [cam.x, cam.y, cam.z]);
      order.forEach((i, rank) => { this.glass[i].mesh.renderOrder = rank + 1; });
    }
    const total = this.glass.reduce((n, gl) => n + gl.tris.length / 3, 0);
    if (total > GLASS_SORT_MAX_TRIS) return;   // too many to sort per frame: the body order and the back/front passes stand
    const d = this.camera.getWorldDirection(this.sortDir);
    const pose = [cam.x, cam.y, cam.z, d.x, d.y, d.z];
    const prev = this.glassSortedFor;
    if (prev && pose.every((v, i) => Math.abs(v - prev[i]) < 1e-6 * (1 + Math.abs(v)))) return;
    this.glassSortedFor = pose;
    for (const gl of this.glass) {
      if (!gl.mesh.visible) continue;
      sortTrianglesBackToFront(gl.tris, [cam.x, cam.y, cam.z], this.ortho ? [d.x, d.y, d.z] : null, gl.start, gl.index);
      (gl.mesh.geometry.getIndex() as THREE.BufferAttribute).needsUpdate = true;
    }
  }
  private readonly sortDir = new THREE.Vector3();

  /** Display style, ghost opacity and the body's appearance (colour and material). Cheap; safe to call any time. */
  setLook(look: BodyLook): void {
    this.look = { style: look.style, ghostOpacity: look.ghostOpacity, appearance: { ...look.appearance } };
    this.applyMeshLook();
  }

  private applyMeshLook(): void {
    this.studioEpoch++;
    const spec = styleSpec(this.look.style);
    if (this.mesh) {
      if (this.tintsFresh !== this.mesh.geometry) this.faceLooks(this.mesh.geometry);
      this.tintsFresh = null;
      const mat = this.mesh.material as THREE.MeshStandardMaterial;
      applyBodyLook(mat, this.shownLook(), this.bodyFade(), this.baseTints !== null);
      if (this.baseTints && spec.faces === 'shaded') mat.color.setHex(0xffffff);   // the colour is in the vertices
      else if (this.baseTints && spec.faces === 'translucent') mat.color.setHex(0xffffff);
    }
    const studio = this.studioOn && !this.studioOff && this.studioEdges !== 'normal';
    let ecol = edgeColor(this.look.style, this.lightPreset, this.darkBg);
    let px = edgePixels(this.edgeWidth);
    if (studio) { ecol = new THREE.Color(ecol).lerp(new THREE.Color(STUDIO_BG.bottom), 0.72).getHex(); px = Math.min(px, 1); }
    for (const m of this.edgeMats) { m.color.setHex(ecol); m.linewidth = px; }
    if (this.hull) {
      const hm = this.hull.material as THREE.ShaderMaterial;
      hm.uniforms.uColor.value.setHex(ecol); hm.uniforms.uWidth.value = px * 0.9;
      const faces = styleSpec(this.look.style).faces;
      this.hull.visible = this.silhouette && !studio && (faces === 'shaded' || faces === 'white') && !this.sectionView.active && this.bodyFade() >= 1;
    }
    const edgesOn = (spec.edges === 'always' || (spec.edges === 'layer' && this.layerOn('edges'))) && !(studio && this.studioEdges === 'none');
    if (this.edgeLines) {
      this.edgeLines.visible = edgesOn;
    }
    if (this.hiddenEdgeLines) this.hiddenEdgeLines.visible = edgesOn && spec.hiddenEdges;
    this.applyAnalysis();
    this.applyOwnBodies();
    this.applyGlassStyle();
    this.enforceCagePreview();
    this.requestRender();
  }

  /** While a cage preview or Cage-only view is active the bodies stay hidden, whatever re-applies the look. */
  private enforceCagePreview(): void {
    if (!this.cagePreview && !this.cageHideModel) return;
    // marked when hidden, so releaseCageHide shows it again: also a body built meanwhile (a cage edit's rebuild lands before its preview is cleared)
    for (const o of [this.mesh, this.hull, this.edgeLines, this.hiddenEdgeLines]) if (o) { if (o.visible) o.userData.cageHidden = true; o.visible = false; }
    for (const o of [...this.own.map((x) => x.mesh), ...this.glass.map((x) => x.mesh)]) if (o) o.visible = false;
  }
  /** Show again what the cage preview or the Cage view hid, and only that (the look's own choices, such as hidden edges off, stay). */
  private releaseCageHide(): void { for (const o of [this.mesh, this.hull, this.edgeLines, this.hiddenEdgeLines]) if (o?.userData.cageHidden) { o.visible = true; delete o.userData.cageHidden; } }

  /** Surface analysis (zebra, curvature maps, draft colours, curvature comb), viewer-only like the look. */
  setAnalysis(o: Partial<AnalysisOptions>): void {
    this.analysisOpts = sanitizeAnalysis({ ...this.analysisOpts, ...o });
    this.applyAnalysis();
    this.applyOwnBodies();
    this.enforceCagePreview();
    this.requestRender();
  }
  getAnalysis(): AnalysisOptions { return this.analysisOpts; }
  /** The kernel's exact curvature for the body on screen; the Gaussian and mean maps draw it instead of the estimate. Null goes back to the estimate. */
  setExactCurvature(bodies: ExactCurvatureBody[] | null): void {
    this.exactCurv = bodies && bodies.length ? bodies : null;
    this.applyAnalysis();
    this.requestRender();
  }
  setDeviationFn(fn: ((p: [number, number, number]) => number) | null): void { this.analysis.setDeviationFn(fn); this.applyAnalysis(); this.requestRender(); }
  /** True while the colour map on screen is the kernel's exact curvature. */
  get exactCurvatureShown(): boolean { return this.analysis.exactShown; }
  private applyAnalysis(): void {
    const b = this.box;
    const size = b ? Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) : 1;
    const faces = ['shaded', 'translucent'].includes(styleSpec(this.look.style).faces);
    if (this.cagePreview && this.cagePreviewOwnColours) return;   // the preview brings its own colours and legend
    const was = this.analysis.exactShown;
    this.analysis.hideExact();
    this.analysis.apply({ mesh: this.mesh, grouped: this.grouped, faces, tints: this.baseTints, o: this.analysisOpts, lines: this.combLines, size, combVisible: true, dragging: this.handleLayer.dragging });
    const m = this.analysisOpts.mode;
    if (this.exactCurv && faces && (m === 'gaussian' || m === 'mean')) this.analysis.showExact(this.mesh, this.exactCurv, m);
    if (!was && !this.analysis.exactShown) return;
    if (this.highlightAsked.length) this.setHighlight(this.highlightAsked);
    if (this.hoverObj) this.setHover(...this.hoverAsked);
    if (this.featureHoverIds.length) this.setFeatureHover(this.featureHoverIds, this.featureHoverSolid);
    this.buildIssueMeshes();
  }

  /** The environment of the reflections: the HDRI when one is chosen and loaded (loading starts here), else the built-in studio light. */
  private activeEnv(): THREE.Texture | null {
    const id = this.hdriId;
    if (!id) return this.envTex;
    if (this.hdris.has(id)) return this.hdris.get(id) ?? this.envTex;
    if (!this.hdriPending.has(id)) {
      this.hdriPending.add(id);
      void loadHdri(id, this.renderer).then((t) => {
        this.hdriPending.delete(id);
        if (this.disposed) { t?.dispose(); return; }
        this.hdris.set(id, t);
        if (this.hdriId === id) { this.setLighting(this.lightPreset); this.requestRender(); }
      });
    }
    return this.envTex;
  }
  /** Use an HDRI environment (a library id) for the reflections instead of the studio light; null goes back to the studio. */
  setEnvironment(id: string | null): void {
    if (id === this.hdriId) return;
    this.hdriId = id;
    this.setLighting(this.lightPreset); this.requestRender();
  }

  /** Light preset (studio, flat, high contrast, technical), the intensity slider (0.3 to 2) and the reflections switch. */
  setLighting(p: LightPreset, intensity = this.lightIntensity, reflections = this.reflections): void {
    this.lightPreset = p; this.lightIntensity = intensity; this.reflections = reflections;
    const l = effectiveLight(p, intensity, reflections);
    this.hemi.color.set(l.sky); this.hemi.groundColor.set(l.ground); this.hemi.intensity = l.hemi;
    this.sun.intensity = l.sun;
    const env = this.activeEnv();
    this.scene.environment = env && l.env > 0 ? env : null;
    this.scene.environmentIntensity = l.env * (this.studioOn && !this.studioOff ? STUDIO_ENV_BOOST : 1);
    this.metalScale = Math.min(1, l.env);
    this.renderer.toneMappingExposure = l.exposure;
    this.sunOffset.set(-0.42, 0.62, 0.66).multiplyScalar(100);
    this.applyMeshLook();
  }

  /** Edge line width and the silhouette outline (a dark outline around the body where no feature edge lies). */
  setEdges(width: EdgeWidth, silhouette: boolean): void { this.edgeWidth = width; this.silhouette = silhouette; this.applyMeshLook(); }

  /** The appearance of each component of an assembly (by component id); a face of a component not listed takes the body's. */
  setComponentLooks(m: ReadonlyMap<string, Appearance> | null): void {
    this.compLooks = new Map(m ?? []);
    this.applyMeshLook();
  }

  /** Per-face colour (and finish) of the body: the surface tint, the component's colour in an assembly, white for technical. Sets `baseTints`. */
  /** The geometry whose face colours setBody has just painted (cleared by the applyMeshLook that follows). */
  private tintsFresh: THREE.BufferGeometry | null = null;
  private faceLooks(geo: THREE.BufferGeometry): void {
    const g = this.grouped;
    if (!g) return;
    const technical = this.lightPreset === 'technical';
    const comps = !technical && this.compLooks.size > 0 && styleSpec(this.look.style).faces !== 'white';
    const perBody = !technical && this.faceLookMap.size > 0 && styleSpec(this.look.style).faces !== 'white';
    if (!comps && !perBody && !this.surfaceFaces.size) {
      this.baseTints = null;
      if (geo.getAttribute('color')) geo.deleteAttribute('color');
      const a = geo.getAttribute('aSurf') as THREE.BufferAttribute | undefined;
      if (a) { a.array.fill(-1); a.needsUpdate = true; }
      return;
    }
    const nv = g.positions.length / 3;
    let col = geo.getAttribute('color') as THREE.BufferAttribute | undefined;
    if (!col || col.count !== nv || this.analysisColored()) { col = new THREE.BufferAttribute(new Float32Array(nv * 3), 3); geo.setAttribute('color', col); }
    const surf = geo.getAttribute('aSurf') as THREE.BufferAttribute;
    const c = this.tmpColor, own = this.shownLook().appearance;
    for (const r of g.ranges) {
      const app = (comps && this.compLooks.get(this.ownerFn(r.name) ?? '')) || own;
      const fl = perBody ? this.faceLookMap.get(r.name) : undefined;
      c.set(fl?.color ?? app.color);
      if (this.surfaceFaces.has(r.name)) c.multiply(this.tintColor.setRGB(SURFACE_TINT[0], SURFACE_TINT[1], SURFACE_TINT[2]));
      const mp = fl && fl.roughness !== null ? this.scaledFinish({ roughness: fl.roughness, metalness: fl.metalness ?? 0 }) : this.scaledFinish(materialParams(app.material));
      const custom = comps || (fl !== undefined && fl.roughness !== null);
      // straight into the arrays: setXYZ / setXY per vertex cost ~100 ms on a 186k-triangle part
      const ca = col.array as Float32Array, sa = surf.array as Float32Array, ro = custom ? mp.roughness : -1, me = custom ? mp.metalness : -1;
      for (let v = r.start, end = r.start + r.count; v < end; v++) {
        ca[v * 3] = c.r; ca[v * 3 + 1] = c.g; ca[v * 3 + 2] = c.b;
        sa[v * 2] = ro; sa[v * 2 + 1] = me;
      }
    }
    col.needsUpdate = true; surf.needsUpdate = true;
    this.baseTints = col.array as Float32Array;
  }
  /** The look the body is drawn with: technical paints every face matte white. */
  private shownLook(): BodyLook {
    const l = this.look;
    const appearance = this.lightPreset === 'technical' ? { color: TECHNICAL_FACE, material: 'matte' as const } : l.appearance;
    return { ...l, appearance, metalScale: this.metalScale };
  }
  /** Metal needs reflections: with little or no studio light the metalness fades out so faces do not go black. */
  private metalScale = 1;
  private scaledFinish(p: { roughness: number; metalness: number }): { roughness: number; metalness: number } {
    return { roughness: p.roughness, metalness: p.metalness * this.metalScale };
  }
  private readonly tmpColor = new THREE.Color();
  private readonly tintColor = new THREE.Color();
  private analysisColored(): boolean { return this.analysisOpts.mode === 'gaussian' || this.analysisOpts.mode === 'mean' || this.analysisOpts.mode === 'draft'; }

  /** The outline reads the canvas size in pixels. */
  private hullSize(): void {
    if (!this.hull) return;
    (this.hull.material as THREE.ShaderMaterial).uniforms.uInvSize.value.set(2 / Math.max(1, this.host.clientWidth), 2 / Math.max(1, this.host.clientHeight));
  }

  setBackground(mode: BackgroundMode): void { this.bgMode = mode; this.applyBackground(); }

  private skyHour: number | null = null;
  /** A sky gradient for the hour (0 to 24) instead of the chosen background; null goes back to the background. Viewer-only. */
  setSky(hour: number | null): void { const h = hour === null ? null : sanitizeHour(hour); if (h === this.skyHour) return; this.skyHour = h; this.applyBackground(); }
  private applyBackground(): void {
    const css = getComputedStyle(this.host);
    const theme = { top: css.getPropertyValue('--vp-top').trim() || '#cfd8e4', bottom: css.getPropertyValue('--vp-bottom').trim() || '#e6eaf0' };
    const c = this.studioOn && !this.studioOff ? { top: STUDIO_BG.top, bottom: STUDIO_BG.bottom } : this.skyHour !== null ? skyColors(this.skyHour) : backgroundColors(this.bgMode, theme);
    this.host.setAttribute('data-frost', frostFor(c, 'top')); this.host.setAttribute('data-frost-bottom', frostFor(c, 'bottom'));
    document.documentElement.setAttribute('data-frost', frostFor(c, 'top'));
    this.darkBg = new THREE.Color(c.bottom).getHSL({ h: 0, s: 0, l: 0 }).l < 0.4;
    this.bgTexture?.dispose(); this.bgTexture = null;
    if (c.top === c.bottom) this.scene.background = new THREE.Color(c.bottom);
    else {
      const cv = document.createElement('canvas'); cv.width = 2; cv.height = 256;
      const g = cv.getContext('2d');
      if (g) {
        const grad = g.createLinearGradient(0, 0, 0, 256);
        grad.addColorStop(0, c.top); grad.addColorStop(1, c.bottom);
        g.fillStyle = grad; g.fillRect(0, 0, 2, 256);
        const tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        this.bgTexture = tex; this.scene.background = tex;
      } else this.scene.background = new THREE.Color(c.bottom);
    }
    this.requestRender();
  }

  /** Viewer-only hiding: the whole body, and sketches / curves / planes by id (never saved in the document). */
  setHidden(o: { body: boolean; ids: Iterable<string> }): void {
    const ids = new Set(o.ids);
    const changed = o.body !== this.bodyHidden || ids.size !== this.hiddenIds.size || [...ids].some((i) => !this.hiddenIds.has(i));
    this.bodyHidden = o.body;
    this.hiddenIds = ids;
    this.applyMeshLook();
    if (changed && this.lastBody) {
      const names = [...this.selectedNames];
      this.keepView = true;
      try { this.setBody(this.lastBody); } finally { this.keepView = false; }
      this.setHighlight(names);
      this.setFeatureHover(this.featureHoverIds, this.featureHoverSolid);   // a hidden body loses its tint
    }
  }

  private threadItems: ViewThread[] = [];
  private threadGroup: THREE.Group | null = null;
  /** Cosmetic threads from the regen result (modelled ones are real geometry and need no marker). Kept, so a rebuilt body redraws them. */
  setThreads(items: ViewThread[]): void {
    this.threadItems = items;
    this.buildThreads();
    this.buildThreadFocus();
  }
  private threadFocusId: string | null = null;
  private threadFocusObj: THREE.Object3D | null = null;
  /**
   * Light up the thread being edited: a bracket along the axis for its length (an orange line beside the face with a tick at
   * each end), drawn from the thread's entry (modelled or cosmetic alike). null clears it. The threaded face itself is lit by the
   * selection highlight (the app adds it); this adds only the length range.
   */
  setThreadFocus(id: string | null): void {
    this.threadFocusId = id;
    this.buildThreadFocus();
  }
  private buildThreadFocus(): void {
    this.dropFat(this.threadFocusObj);
    this.threadFocusObj = null;
    this.requestRender();
    const th = this.threadFocusId ? this.threadItems.find((x) => x.id === this.threadFocusId) : undefined;
    if (!th || !th.start || !th.dir) return;
    const dir = new THREE.Vector3(...(th.dir as [number, number, number])).normalize();
    const o = new THREE.Vector3(...(th.start as [number, number, number]));
    const seed = Math.abs(dir.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const u = new THREE.Vector3().crossVectors(dir, seed).normalize();
    const r = th.major / 2;
    const off = r + Math.max(1.5, r * 0.3);
    const at = (radial: number, d: number) => o.clone().addScaledVector(u, radial).addScaledVector(dir, d);
    const pt = (v: THREE.Vector3) => [v.x, v.y, v.z];
    const segs = [[pt(at(off, 0)), pt(at(off, th.length))], [pt(at(r, 0)), pt(at(off * 1.08, 0))], [pt(at(r, th.length)), pt(at(off * 1.08, th.length))]];
    const l = this.addFatLines(segs as never, 0xff8a00, this.hlWidth + 0.8, true);
    if (l) { l.renderOrder = 8; (l.material as LineMaterial).depthTest = false; this.threadFocusObj = l; }
  }
  private buildThreads(): void {
    this.dropThreadGroup();
    this.threadMats = [];
    const items = this.threadItems.filter((th) => !th.modeled && th.start && th.dir);
    if (!items.length) { this.requestRender(); return; }
    this.drawThreads(items);
  }
  private dropThreadGroup(): void {
    if (this.threadGroup) {
      this.scene.remove(this.threadGroup);
      this.threadGroup.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as (THREE.Material & { map?: THREE.Texture | null }) | undefined;
        mat?.map?.dispose?.(); mat?.dispose?.();
      });
      this.fatMaterials = this.fatMaterials.filter((m) => this.threadMats.indexOf(m) < 0);
      this.threadGroup = null;
    }
  }
  private drawThreads(items: ViewThread[]): void {
    const group = new THREE.Group();
    group.userData.pickable = false;
    for (const th of items) {
      const dir = new THREE.Vector3(...(th.dir as [number, number, number])).normalize();
      const o = new THREE.Vector3(...(th.start as [number, number, number]));
      const seed = Math.abs(dir.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
      const u = new THREE.Vector3().crossVectors(dir, seed).normalize();
      const v = new THREE.Vector3().crossVectors(dir, u).normalize();
      // the root of an external thread, the major diameter of an internal one: the thin line CAD drawings use
      const r = (th.internal ? th.major : th.minor) / 2;
      const at = (a: number, d: number) => o.clone().addScaledVector(u, Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r).addScaledVector(dir, d);
      const segs: number[][][] = [];
      const ring = (d: number) => { const p: number[][] = []; for (let i = 0; i <= 48; i++) { const q = at((i / 48) * Math.PI * 2, d); p.push([q.x, q.y, q.z]); } return p; };
      segs.push(ring(0));
      segs.push(ring(th.length));
      // with a usable pitch the thread is a helix along its length (see threadHelix.ts); without one the old four lines mark the extent
      const helix = threadHelix(th);
      if (!helix) for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) { const p0 = at(a, 0), p1 = at(a, th.length); segs.push([[p0.x, p0.y, p0.z], [p1.x, p1.y, p1.z]]); }
      if (helix) {
        const hl = this.addFatLines([helix.points] as never, 0x1f6feb, 1.2, true, 0.9);
        if (hl) {
          this.scene.remove(hl);
          const hm = hl.material as LineMaterial;
          hm.depthTest = false; hl.renderOrder = 5;
          this.threadMats.push(hm);
          group.add(hl);
        }
      }
      const lines = this.addFatLines(segs as never, 0x1f6feb, 1.2, true, 0.8);
      if (lines) {
        this.scene.remove(lines);                       // addFatLines adds to the scene; the thread group owns it
        const m = lines.material as LineMaterial;
        m.depthTest = false; m.dashed = true; m.dashSize = r * 0.18; m.gapSize = r * 0.12;
        lines.computeLineDistances(); lines.renderOrder = 5;
        this.threadMats.push(m);
        group.add(lines);
      }
      const s = textLabel(th.size + (th.hand === 'left' ? ' LH' : ''));
      const p = at(0, th.length / 2).addScaledVector(u, r * 0.0 + Math.max(r * 0.35, 1));
      s.position.copy(p);
      group.add(s);
    }
    group.visible = this.layerOn('threads');
    this.scene.add(group);
    this.threadGroup = group;
    this.requestRender();
  }
  private threadMats: LineMaterial[] = [];

  private sketchItems: Array<{ id: string; frame: ViewFrame; sketch: unknown }> = [];
  private shapeHover: THREE.Object3D | null = null;
  /** Light up some entities of a sketch of the body (the shape row the pointer is over in the editor); null clears it. */
  highlightSketchEntities(sketchId: string | null, entityIds: string[]): void {
    this.dropFat(this.shapeHover);
    this.shapeHover = null;
    this.requestRender();
    if (!sketchId || !entityIds.length) return;
    const item = this.sketchItems.find((s) => s.id === sketchId);
    if (!item) return;
    const sk = item.sketch as { entities: Array<{ id: string }> };
    const only = { ...item, sketch: { ...sk, entities: sk.entities.filter((e) => entityIds.includes(e.id)) } };
    const polys = sketchPolylines([only as never]).flatMap((s) => s.polylines);
    const l = this.addFatLines(polys, 0x0b74dc, Math.max(this.hlWidth, 3), true);
    if (l) { l.renderOrder = 9; (l.material as LineMaterial).depthTest = false; this.shapeHover = l; }   // on top: the sketch may lie on a face turned away
  }
  private gapMark: THREE.Object3D | null = null;
  /** Mark the gap between the loose ends of an almost closed sketch chain: a red line from `a` to `b` (sketch coordinates). Null clears it. */
  highlightSketchGap(sketchId: string | null, a?: [number, number], b?: [number, number]): void {
    this.dropFat(this.gapMark);
    this.gapMark = null;
    this.requestRender();
    if (!sketchId || !a || !b) return;
    const item = this.sketchItems.find((s) => s.id === sketchId);
    if (!item) return;
    const marker = {
      ...item,
      sketch: { ...(item.sketch as object), points: [{ id: 'gap1', x: a[0], y: a[1] }, { id: 'gap2', x: b[0], y: b[1] }], entities: [{ id: 'gap', type: 'line', p1: 'gap1', p2: 'gap2' }] },
    };
    const polys = sketchPolylines([marker as never]).flatMap((x) => x.polylines);
    const l = this.addFatLines(polys, 0xd62828, Math.max(this.hlWidth, 3) + 1, true);
    if (l) { l.renderOrder = 9; (l.material as LineMaterial).depthTest = false; this.gapMark = l; }
  }
  private hlWidth = 3;
  /** Thickness in pixels of the hover and selection lines of edges. */
  setHighlightWidth(w: number): void {
    this.hlWidth = w;
    for (const o of [this.hoverObj, this.edgeHighlight]) {
      const m = (o as LineSegments2 | null)?.material as LineMaterial | undefined;
      if (m && 'linewidth' in m) m.linewidth = w;
    }
    this.requestRender();
  }
  private selectedNames = new Set<string>();
  private edgeHighlight: LineSegments2 | null = null;
  private hoverObj: THREE.Object3D | null = null;

  private edgeIndex(name: string): number {
    return this.edges.findIndex((e, i) => (e.key ?? `edge#${i}`) === name);
  }
  /** Round dots, a fixed size on screen, drawn on top, for hovered or selected corners. */
  private vertexDots(points: number[][], color: number): THREE.Points {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
    const mat = new THREE.PointsMaterial({ color, size: Math.max(9, this.hlWidth * 3 + 4), sizeAttenuation: false, depthTest: false, transparent: true });
    const pts = new THREE.Points(geo, mat);
    pts.renderOrder = 8; pts.userData.pickable = false;
    this.scene.add(pts);
    return pts;
  }

  private dropFat(o: THREE.Object3D | null): void {
    if (!o) return;
    this.scene.remove(o);
    const l = o as LineSegments2 | THREE.Mesh;
    l.geometry.dispose();
    const m = l.material as THREE.Material;
    this.fatMaterials = this.fatMaterials.filter((x) => x !== (m as unknown));
    this.retire(m);
  }

  /** Whether `name` (a face, an edge, a vertex or a body) is something on screen that `setHover` can light: false for a broken reference. */
  canHighlight(name: string): boolean {
    if (!name) return false;
    if (pointOfName(name) || this.edgeIndex(name) >= 0) return true;
    if (name === BODY) return !!this.grouped;
    if (name.startsWith('@body:')) return this.bodyList.some((b) => b.name === name);
    return !!this.grouped?.ranges.some((r) => r.name === name);
  }

  /** The face or edge under the pointer: a lighter fill for a face, an amber thick line for an edge (selected ones keep their own look). */
  private hoverAsked: [string | null, boolean, number[][][] | null | undefined] = [null, false, null];
  private highlightAsked: string[] = [];

  setHover(name: string | null, force = false, lines?: number[][][] | null): void {   // `lines`: polylines to light instead of a name (edges the view no longer holds, a Fillet card's)
    this.hoverAsked = [name, force, lines];
    this.dropFat(this.hoverObj);
    this.hoverObj = null;
    this.requestRender();
    if ((!name && !lines?.length) || (name && !force && this.selectedNames.has(name))) return;
    const vp = name ? pointOfName(name) : null;
    if (vp) { this.hoverObj = this.vertexDots([vp], 0xffa21f); return; }
    const ei = name ? this.edgeIndex(name) : -1;
    if (lines?.length || ei >= 0) {
      const l = this.addFatLines((lines?.length ? lines : [this.edges[ei].pts]) as never, 0xffa21f, this.hlWidth, true);
      if (l) { l.renderOrder = 6; this.hoverObj = l; }
      return;
    }
    if (!this.grouped || !name) return;
    const { positions: pos, normals: nor } = this.analysis.faceTint(this.grouped, this.expandNames([name]));
    if (!pos.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      color: force ? 0xffa21f : 0x7fc1ff, emissive: force ? 0xffa21f : 0x7fc1ff, emissiveIntensity: force ? 0.5 : 0.25, transparent: true, opacity: force ? 0.85 : 0.55,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, side: THREE.DoubleSide, depthWrite: false,
    }));
    m.userData.pickable = false;
    this.scene.add(m);
    this.hoverObj = m;
  }

  private ownerFn: (name: string) => string | null = nameOwner;
  /** Which feature (or component) owns a face / edge name; the default reads the id before the first dot. The app swaps it in assemblies. */
  setOwnerFn(fn: ((name: string) => string | null) | null): void { this.ownerFn = fn ?? nameOwner; }
  private featureHoverIds: string[] = [];
  private featureHoverSolid = false;
  private featureHoverObjs: THREE.Object3D[] = [];
  private lastScale = 25;
  private dropFeatureHover(): void {
    for (const o of this.featureHoverObjs) this.dropFat(o);
    this.featureHoverObjs = [];
  }
  /** Soft tint on everything the features with these ids made: their faces and edges (names that start with the id), their
   *  sketch curves, curves and plane. A different, quieter colour than a hovered or selected face. Empty list clears it. */
  setFeatureHover(ids: string[], solidOnly = false): void {
    this.featureHoverIds = [...ids];
    this.featureHoverSolid = solidOnly;
    this.dropFeatureHover();
    this.requestRender();
    if (!ids.length) return;
    const want = new Set(ids);
    if (this.grouped) {
      const names = this.grouped.ranges.map((r) => r.name).filter((n) => want.has(this.ownerFn(n) ?? '') && !this.hiddenIds.has(this.ownerFn(n) ?? ''));
      const g = names.length ? this.analysis.faceTint(this.grouped, names) : null;
      if (g && g.positions.length) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(g.positions, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.normals, 3));
        const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
          color: FEATURE_HOVER, emissive: FEATURE_HOVER, emissiveIntensity: solidOnly ? 0.55 : 0.3, transparent: true, opacity: solidOnly ? 0.8 : 0.5,
          polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide, depthWrite: false,
        }));
        m.userData.pickable = false;
        m.renderOrder = 3;
        this.scene.add(m);
        this.featureHoverObjs.push(m);
      }
    }
    const polys: Polyline[] = this.edges.filter((e) => e.key && want.has(this.ownerFn(e.key) ?? '') && !this.hiddenIds.has(this.ownerFn(e.key) ?? '')).map((e) => e.pts as never);
    const b = this.lastBody;
    if (b && !solidOnly) {
      polys.push(...sketchPolylines((b.sketches ?? []).filter((x) => want.has(x.id) && !this.hiddenIds.has(x.id)) as never).flatMap((x) => x.polylines));
      polys.push(...curvePolylines((b.curves ?? []).filter((x) => want.has(x.id) && !this.hiddenIds.has(x.id)) as never).flatMap((x) => x.polylines));
      polys.push(...planeOutlines((b.planes ?? []).filter((x) => want.has(x.id) && !this.hiddenIds.has(x.id)) as never, this.lastScale).map((q) => q.quad as never));
    }
    if (polys.length) {
      const l = this.addFatLines(polys, FEATURE_HOVER_LINE, this.hlWidth, true);
      if (l) { l.renderOrder = 6; this.featureHoverObjs.push(l); }
    }
  }

  private selectedSketchId: string | null = null;
  private selectedSketchObj: THREE.Object3D | null = null;
  /** The sketch selected in the tree (not being edited): drawn thicker and blue, over the sketch layer, so it can be found in the view. null clears it. */
  setSelectedSketch(id: string | null): void {
    this.selectedSketchId = id;
    this.dropFat(this.selectedSketchObj);
    this.selectedSketchObj = null;
    this.requestRender();
    const polys = selectedSketchPolylines(this.lastBody?.sketches as never, id, this.hiddenIds);
    if (!polys.length) return;
    const l = this.addFatLines(polys, SKETCH_SELECTED_LINE, Math.max(this.hlWidth, 3.5), true);
    if (l) { l.renderOrder = 7; l.userData.pickable = false; this.selectedSketchObj = l; }
  }

  private issueFaces: Record<string, 'error' | 'warn' | 'info'> = {};
  private issueMeshes: THREE.Mesh[] = [];
  private issueHover: THREE.Object3D[] = [];
  private static readonly ISSUE_COLOUR = { error: 0xd1242f, warn: 0xe5a00d, info: 0x2f7fd6 };

  /** Tint the faces named by design-check issues (worst severity per face). Shown while the `issues` layer is on; kept across rebuilds. */
  setIssueFaces(map: Record<string, 'error' | 'warn' | 'info'>): void {
    this.issueFaces = { ...map };
    this.buildIssueMeshes();
  }
  private dropIssueMeshes(): void {
    for (const m of this.issueMeshes) { this.scene.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    this.issueMeshes = [];
  }
  private buildIssueMeshes(): void {
    this.dropIssueMeshes();
    this.requestRender();
    if (!this.grouped) return;
    for (const sev of ['error', 'warn', 'info'] as const) {
      const names = Object.keys(this.issueFaces).filter((n) => this.issueFaces[n] === sev);
      if (!names.length) continue;
      const { positions, normals } = this.analysis.faceTint(this.grouped, names);
      if (!positions.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: Viewport.ISSUE_COLOUR[sev], transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      }));
      m.userData.pickable = false;
      m.visible = this.layerOn('issues');
      m.renderOrder = 2;
      this.scene.add(m);
      this.issueMeshes.push(m);
    }
  }

  private dropIssueHover(): void {
    for (const o of this.issueHover) this.dropFat(o);
    this.issueHover = [];
  }
  /** Light several faces and edges at once (an issue under the pointer in the list), amber like a hovered face or edge. */
  setIssueHover(names: string[]): void {
    this.dropIssueHover();
    this.requestRender();
    if (!this.grouped || !names.length) return;
    const g = this.analysis.faceTint(this.grouped, names);
    if (g.positions.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(g.positions, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.normals, 3));
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        color: 0xffa21f, emissive: 0xffa21f, emissiveIntensity: 0.35, transparent: true, opacity: 0.7,
        polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide, depthWrite: false,
      }));
      m.userData.pickable = false;
      this.scene.add(m);
      this.issueHover.push(m);
    }
    const polys = names.map((n) => this.edgeIndex(n)).filter((i) => i >= 0).map((i) => this.edges[i].pts as never);
    if (polys.length) {
      const l = this.addFatLines(polys, 0xffa21f, this.hlWidth, true);
      if (l) { l.renderOrder = 6; this.issueHover.push(l); }
    }
  }

  /** Bring the named faces and edges into view: aim at the middle of their box and move closer or further, keeping the view direction. */
  frameNames(names: string[]): void {
    const b = namesBox(this.grouped, this.edges, names);
    if (!b) return;
    const c = new THREE.Vector3((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2);
    const rad = Math.max(Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) / 2, this.radius() * 0.05);
    const dist = Math.min((rad * 2.4) / Math.sin((this.camera.fov * Math.PI) / 360), this.radius() * 6);
    const dir = this.camera.position.clone().sub(this.controls.target);
    if (dir.lengthSq() < 1e-9) dir.set(1, 0.8, 1);
    dir.normalize().multiplyScalar(dist);
    this.controls.target.copy(c);
    this.camera.position.copy(c).add(dir);
    this.updateClip();
    this.controls.update();
    this.requestRender();
  }

  setHighlight(names: string[]): void {
    const asked = names;
    this.highlightAsked = [...asked];
    names = this.expandNames(names);
    this.selectedNames = new Set([...asked, ...names]);
    this.dropFat(this.edgeHighlight);
    this.edgeHighlight = null;
    const verts = names.map(pointOfName).filter((p): p is number[] => !!p);
    if (verts.length) this.edgeHighlight = this.vertexDots(verts, 0x0b74dc) as never;
    const polys = names.map((n) => this.edgeIndex(n)).filter((i) => i >= 0).map((i) => this.edges[i].pts as never);
    if (polys.length) {
      const l = this.addFatLines(polys, 0x0b74dc, this.hlWidth, true);
      if (l) { l.renderOrder = 7; this.edgeHighlight = l; }
    }
    if (this.highlight) {
      this.scene.remove(this.highlight);
      this.highlight.geometry.dispose();
      (this.highlight.material as THREE.Material).dispose();
      this.highlight = null;
    }
    if (this.grouped && names.length) {
      const { positions: pos, normals: nor } = this.analysis.faceTint(this.grouped, names);
      if (pos.length) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        // a selected clear body stays see-through, so what is behind it can still be read
        const clear = names.every((n) => this.glassFaces.has(n) || !this.grouped!.ranges.some((r) => r.name === n));
        this.highlight = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
          color: 0x0b74dc, emissive: 0x0b74dc, emissiveIntensity: 0.35,
          polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide,
          ...(clear && this.glassFaces.size ? { transparent: true, opacity: 0.4, depthWrite: false } : {}),
        }));
        this.scene.add(this.highlight);
      }
    }
    this.requestRender();
  }

  /** Look at the target from this direction (an axis or a diagonal), keeping the distance. The up vector is Y, with a
   *  tiny tilt for the straight-down and straight-up views so the camera never flips. */
  setViewDir(dir: [number, number, number]): void {
    if (dir[0] === 0 && dir[1] === 0 && dir[2] === 0) return;
    this.anim = null;
    const dist = this.camera.position.distanceTo(this.controls.target) || this.radius() * 3;
    const t = this.controls.target;
    const pose = poseForDirection([t.x, t.y, t.z], dir, dist, this.upAxis);
    this.camera.up.copy(pose.up);
    this.camera.position.copy(pose.position);
    this.camera.lookAt(this.controls.target);
    this.controls.update();
    if (this.sketchEdit) this.rebuildSketchGrid();
    this.requestRender();
  }

  /** The pose the view is heading for: where a running animation ends, else the camera as it is (so quick repeated steps add up exactly). */
  private currentPose(): ViewPose {
    if (this.anim) return this.anim.to;
    const d = this.camera.position.clone().sub(this.controls.target).normalize();
    return { dir: [d.x, d.y, d.z], up: [this.camera.up.x, this.camera.up.y, this.camera.up.z] };
  }

  /** Turn the camera about the target to a pose (and move the target to `target`), animated unless the user prefers reduced motion. */
  private animateTo(pose: ViewPose, target?: THREE.Vector3, distTo?: number): void {
    const to = offPolePose(pose, this.upAxis);
    const goal = target ?? this.controls.target.clone();
    const dist = this.camera.position.distanceTo(this.controls.target) || this.radius() * 3;
    const q1 = poseQuaternion(to);
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.anim = { t0: performance.now(), ms: reduce ? 0 : 220, q0: this.camera.quaternion.clone(), q1, to: pose, from: this.controls.target.clone(), target: goal, dist, distTo: distTo ?? dist };
    this.stepAnim(this.anim.t0 + (reduce ? 1 : 0));
  }

  private stepAnim(now: number): void {
    const a = this.anim;
    if (!a) return;
    const k = a.ms <= 0 ? 1 : Math.min(1, (now - a.t0) / a.ms);
    const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;   // ease in and out
    const pose = k >= 1 ? offPolePose(a.to, this.upAxis) : poseOfQuaternion(a.q0.clone().slerp(a.q1, e));
    const t = a.from.clone().lerp(a.target, e);
    this.controls.target.copy(t);
    this.camera.up.set(...pose.up);
    this.camera.position.copy(t).add(new THREE.Vector3(...pose.dir).normalize().multiplyScalar(a.dist + (a.distTo - a.dist) * e));
    this.camera.lookAt(t);
    this.controls.update(); if (a.distTo !== a.dist) this.updateClip();
    if (k >= 1) { this.anim = null; if (this.sketchEdit) this.rebuildSketchGrid(); }
    this.requestRender();
  }

  /** Snap to the view from a cube face, edge or corner (animated). The up axis stays up on screen. */
  snapView(dir: [number, number, number]): void {
    if (!dir[0] && !dir[1] && !dir[2]) return;
    this.animateTo(snapPose(dir, this.upAxis));
  }

  /** The arrow ring: turn the view up, down, left or right by `stepDeg` (a drag in that direction moves the model the same way). */
  turnView(turn: ViewTurn, stepDeg = DEFAULT_STEP): void {
    this.animateTo(turnPose(this.currentPose(), turn, stepDeg, this.upAxis));
  }

  /** The roll arrows: turn the view about the direction of view, clockwise or counter-clockwise on screen. */
  rollView(roll: ViewRoll, stepDeg = DEFAULT_STEP): void {
    this.animateTo(rollPose(this.currentPose(), roll, stepDeg));
  }

  private turntableRaf = 0;
  private turntableStopFns: Array<() => void> = [];
  get turntableRunning(): boolean { return this.turntableRaf !== 0; }
  /** A turntable: the camera orbits the target about the up axis at a steady rate (one turn in `secondsPerRev`, default 12), counter-clockwise seen from above unless `clockwise`. `loop` false stops after one turn.
   *  It uses the current elevation and distance. Any drag, wheel or touch on the view stops it; so does `stopTurntable()`. `onDone` runs when it ends for any reason. */
  turntable(o: { secondsPerRev?: number; clockwise?: boolean; loop?: boolean; onDone?: () => void } = {}): void {
    this.stopTurntable();
    const spr = o.secondsPerRev && o.secondsPerRev > 0 ? o.secondsPerRev : 12;
    const sign = o.clockwise ? -1 : 1, loop = o.loop !== false;
    const pxPerRad = 1 / 0.012;   // rig.orbitBy turns dx pixels into dx * 0.012 radians
    let last = performance.now(), turned = 0;
    const end = (): void => { cancelAnimationFrame(this.turntableRaf); this.turntableRaf = 0; for (const f of this.turntableStopFns) f(); this.turntableStopFns = []; o.onDone?.(); };
    const user = (): void => end();
    for (const ev of ['pointerdown', 'wheel', 'touchstart'] as const) { this.dom.addEventListener(ev, user, { passive: true }); this.turntableStopFns.push(() => this.dom.removeEventListener(ev, user)); }
    const step = (now: number): void => {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      const rad = (2 * Math.PI * dt) / spr;
      turned += rad;
      this.orbitBy(-sign * rad * pxPerRad, 0);
      if (!loop && turned >= 2 * Math.PI) { end(); return; }
      this.turntableRaf = requestAnimationFrame(step);
    };
    this.turntableRaf = requestAnimationFrame(step);
  }
  stopTurntable(): void { if (!this.turntableRaf) return; cancelAnimationFrame(this.turntableRaf); this.turntableRaf = 0; for (const f of this.turntableStopFns) f(); this.turntableStopFns = []; }

  /** The home button: the isometric view of the whole model (animated). With nothing to frame (or in a sketch) it only turns. */
  homeView(): void { const h = this.sketchEdit ? null : homeFit(this.camera, this.upAxis, this.center(), this.radius(), this.insets, this.host, drawnPoints(this.poseDraw ? null : this.mesh, this.box, this.meshFrame)); if (h) this.animateTo(h.pose, h.target, h.dist); else this.setView('iso', true); }
  /** The standard view the camera is on now (within half a degree, with the up axis up), or null when it is somewhere else. */
  standardViewNow(): StdView | null {
    const cur = this.currentPose();
    for (const v of ['front', 'back', 'right', 'left', 'top', 'bottom', 'iso'] as StdView[]) {
      if (poseAngle(cur, snapPose(viewDirection(v, this.upAxis), this.upAxis)) < 0.5) return v;
    }
    return null;
  }

  /** Orbit about the target by a drag of dx, dy pixels, in the current orbit mode (turntable about the up axis, or trackball). */
  orbitBy(dx: number, dy: number): void {
    this.anim = null;
    this.rig.orbitBy(dx, dy);
    this.camera.lookAt(this.controls.target);
    this.requestRender();
  }

  /** The camera conventions: which axis is up on screen, how a drag orbits and what it orbits around. Only the camera
   *  changes; the model, its sketches and planes stay where they are. Switching the up axis keeps the target, the
   *  distance and the side of the model the camera is on, and only turns the screen so the new axis is up. */
  setNavigation(n: { upAxis?: UpAxis; orbitMode?: OrbitMode; orbitPivot?: OrbitPivot; zoomSpeed?: number }): void {
    if (n.zoomSpeed !== undefined && n.zoomSpeed > 0) { this.zoomSpeed = n.zoomSpeed; this.controls.zoomSpeed = n.zoomSpeed; }
    if (n.orbitMode) this.rig.mode = n.orbitMode;
    if (n.orbitPivot) this.rig.pivot = n.orbitPivot;
    if (n.upAxis && n.upAxis !== this.upAxis) {
      this.upAxis = n.upAxis;
      this.rig.upAxis = n.upAxis;
      if (!this.sketchEdit) {                       // an open sketch keeps looking normal to its plane
        const pose = switchUpAxis({ position: this.camera.position, target: this.controls.target }, n.upAxis);
        this.camera.up.copy(pose.up);
        this.camera.position.copy(pose.position);
        this.camera.lookAt(this.controls.target);
      }
      this.hemi.position.set(...upVector(n.upAxis));
      this.viewCube?.setUpAxis(n.upAxis);
      this.buildGroundGrid(this.box);
      if (this.dimGroup && this.lastBody?.box) {
        const vis = this.dimGroup.visible;
        this.scene.remove(this.dimGroup);
        this.dimGroup.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); const mat = m.material as THREE.SpriteMaterial | undefined; mat?.map?.dispose?.(); mat?.dispose?.(); });
        this.dimGroup = buildBoxDimensions(this.lastBody.box, n.upAxis);
        if (this.dimGroup) { this.dimGroup.visible = vis; this.scene.add(this.dimGroup); }
      }
      this.controls.update();
      if (this.sketchEdit) this.rebuildSketchGrid();
    }
    this.rig.syncControls();
    this.requestRender();
  }
  getUpAxis(): UpAxis { return this.upAxis; }

  /** Move the view sideways / up by a number of pixels on screen (the camera and its target move together). */
  panBy(dx: number, dy: number): void {
    const dist = this.camera.position.distanceTo(this.controls.target);
    const perPx = (2 * dist * Math.tan((this.camera.fov * Math.PI) / 360)) / Math.max(1, this.dom.clientHeight || this.host.clientHeight);
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 1);
    const move = right.multiplyScalar(-dx * perPx).add(up.multiplyScalar(dy * perPx));
    this.camera.position.add(move);
    this.controls.target.add(move);
    this.camera.updateMatrixWorld();
    this.controls.update();
    this.requestRender();
  }

  setView(v: StdView, animate = false): void {
    const c = this.center();
    const dist = this.camera.position.distanceTo(this.controls.target) || this.radius() * 3;
    if (animate) { this.animateTo(snapPose(viewDirection(v, this.upAxis), this.upAxis), c); return; }
    this.anim = null;
    const pose = poseForDirection([c.x, c.y, c.z], viewDirection(v, this.upAxis), dist, this.upAxis);
    this.controls.target.copy(c);
    this.camera.position.copy(pose.position);
    this.camera.up.copy(pose.up);
    this.camera.lookAt(c);
    this.controls.update();
    this.requestRender();
  }

  fit(): void {
    this.anim = null;
    // in a sketch, Fit frames the SKETCH (its geometry, else a 100 mm view around the origin), never the reference planes or the body
    const sk = this.sketchEdit ? sketchEditFit({ frame: this.sketchEdit.frame as never, sketch: this.sketchEdit.sketch }) : null;
    const c = sk ? new THREE.Vector3(...sk.center) : this.center();
    const r = sk ? sk.radius : this.radius();
    const points = sk ? [] : drawnPoints(this.poseDraw ? null : this.mesh, this.box, this.meshFrame);
    const at = fitCamera(this.camera, c, r, this.camera.position.clone().sub(this.controls.target), this.insets, this.host, points);
    this.controls.target.copy(at.target);
    this.camera.position.copy(at.position);
    this.updateClip();
    this.controls.update();
    this.requestRender();
  }

  private lastPick: [number, number, number] | null = null;
  /** Where the last face click landed on the body (world coordinates), for tools that need a point on a curved face. */
  lastPickPoint(): [number, number, number] | null { return this.lastPick; }
  surfaceAt(x: number, y: number): [number, number, number] | null { const h = this.hit(x, y); return h ? [h.point.x, h.point.y, h.point.z] : null; }   // the part's point seen there on screen
  private readonly refPlanes = new RefPlanes();
  private lastRefPlanes: [RefPlaneId[], RefPlaneId | null, Partial<Record<RefPlaneId, string>>] | null = null;
  private planePick = false;
  /** Plane-picking mode (a sketch is being started): the sheets are drawn stronger, and a pointer near a sheet's outline picks it even where the exact ray misses
   *  (an edge-on sheet), with a wider reach for a finger. The planes themselves are shown with `setRefPlanes`. */
  setRefPlanePick(on: boolean): void {
    if (on === this.planePick) return;
    this.planePick = on;
    this.refPlanes.emphasis = on;
    this.dom.style.cursor = on ? 'pointer' : '';
    if (!on) this.emitRefPlaneHover(null);
    if (this.lastRefPlanes) this.setRefPlanes(...this.lastRefPlanes);
  }
  /** The reference plane at a client position: the exact ray hit, else in plane-picking mode the nearest outline within reach. */
  private refPlaneUnder(cx: number, cy: number, touch: boolean): RefPlaneId | null {
    this.raycaster.setFromCamera(this.ndc(cx, cy), this.camera);
    const hit = this.refPlanes.pick(this.raycaster);
    if (hit || !this.planePick) return hit;
    const r = this.dom.getBoundingClientRect();
    return this.refPlanes.pickNear((v) => { const p = v.clone().project(this.camera); return [r.left + ((p.x + 1) / 2) * r.width, r.top + ((1 - p.y) / 2) * r.height]; }, cx, cy, touch ? PLANE_PICK_TOL.touch : PLANE_PICK_TOL.mouse);
  }
  /** Show reference planes: `show` faintly (an empty part shows all three), `highlight` in orange with its label. */
  setRefPlanes(show: RefPlaneId[], highlight: RefPlaneId | null, labels: Partial<Record<RefPlaneId, string>>): void {
    this.lastRefPlanes = [show, highlight, labels];
    if (!this.refPlanes.group.parent) this.scene.add(this.refPlanes.group);
    this.refPlanes.set(this.box ? this.radius() * 1.4 : 60, show, highlight, labels);
    this.requestRender();
  }

  /** Constant-size sprites are sized as a fraction of the screen times the projection's focal factor, so a narrow field of view
   *  (the parallel view) would blow them up. Scale them by the field of view relative to the 45 degrees they are designed for. */
  private fixSpriteScale(): void {
    const k = Math.tan((this.camera.fov * Math.PI) / 360) / Math.tan((45 * Math.PI) / 360);
    for (const g of [this.refPlanes.group, this.dimGroup, this.threadGroup, this.measureGroup, this.guideGroup]) {
      g?.traverse((o) => {
        const base = o.userData.base as [number, number] | undefined;
        if (base && (o as THREE.Sprite).isSprite) o.scale.set(base[0] * k, base[1] * k, 1);
      });
    }
  }

  // ---- Inspect: section view and measurement leaders (see section.ts, sectionView.ts, measureMarks.ts) ----
  private readonly sectionView: SectionView;
  private sectionSpec: SectionSpec | null = null;
  private measureGroup: THREE.Group | null = null;

  /** Cut the body open with a plane (null removes the cut). The cut face is capped. Survives rebuilds of the body. */
  setSection(spec: SectionSpec | null): void {
    this.sectionSpec = spec;
    this.applySection();
  }
  private applySection(): void {
    this.sectionView.set(this.sectionSpec, this.mesh, this.edgeLines, this.box);
    this.applyMeshLook();   // the silhouette outline is not clipped, so it hides while a section shows
    this.requestRender();
  }

  /** Draw measurement leaders (null or empty removes them). */
  setMeasure(marks: MeasureMark[] | null): void {
    if (this.measureGroup) {
      this.scene.remove(this.measureGroup);
      disposeMarks(this.measureGroup);
      this.measureGroup = null;
    }
    const fb = this.framing();   // the body and the reference meshes: a part of meshes only still sizes its leaders
    const diag = fb ? Math.hypot(fb.max[0] - fb.min[0], fb.max[1] - fb.min[1], fb.max[2] - fb.min[2]) : 100;
    this.measureGroup = marks ? buildMeasureMarks(marks, diag) : null;
    if (this.measureGroup) this.scene.add(this.measureGroup);
    this.requestRender();
  }

  private trailGroup: THREE.Group | null = null;
  /** Draw the path of a point (Motion trail) in `color` (a CSS-style number); null or fewer than two places removes it. */
  setTrail(path: ReadonlyArray<number[]> | null, color = 0x2a6bd1): void {
    if (this.trailGroup) { this.scene.remove(this.trailGroup); disposeMarks(this.trailGroup); this.trailGroup = null; }
    const fb = this.framing();
    const diag = fb ? Math.hypot(fb.max[0] - fb.min[0], fb.max[1] - fb.min[1], fb.max[2] - fb.min[2]) : 100;
    this.trailGroup = path ? buildTrail(path, color, diag) : null;
    if (this.trailGroup) this.scene.add(this.trailGroup);
    this.requestRender();
  }

  /** Colour edges by how well the faces on either side of them meet (green to red; see continuityLines.ts); null or none removes them. */
  setContinuity(lines: ContinuityPolyline[] | null, style?: ContinuityStyle): void {
    this.continuity.setResolution(Math.max(1, this.host.clientWidth), Math.max(1, this.host.clientHeight));
    this.continuity.set(lines, style);
    this.requestRender();
  }

  private guideGroup: THREE.Group | null = null;
  /** Draw guide leaders and angle arcs in blue for the field a wizard has focus in (null or empty removes them); separate from the measure leaders. */
  setGuides(marks: MeasureMark[] | null): void {
    if (this.guideGroup) {
      this.scene.remove(this.guideGroup);
      disposeMarks(this.guideGroup);
      this.guideGroup = null;
    }
    const fb = this.framing();
    const diag = fb ? Math.hypot(fb.max[0] - fb.min[0], fb.max[1] - fb.min[1], fb.max[2] - fb.min[2]) : 100;
    this.guideGroup = marks && marks.length ? buildMeasureMarks(marks, diag, 0x0969da) : null;
    if (this.guideGroup) this.scene.add(this.guideGroup);
    this.requestRender();
  }

  private ortho = false;
  /** Parallel projection is a perspective camera with a very narrow field of view, moved back to keep the same framing:
   *  one camera, so orbit, pan, zoom, picking and the sketch overlay all keep working unchanged. */
  setOrtho(on: boolean): void {
    if (on === this.ortho) return;
    const oldFov = this.camera.fov;
    const newFov = on ? 1 : 45;
    const dir = this.camera.position.clone().sub(this.controls.target);
    const d = dir.length() || this.radius() * 3;
    dir.normalize().multiplyScalar(d * (Math.tan((oldFov * Math.PI) / 360) / Math.tan((newFov * Math.PI) / 360)));
    this.ortho = on;
    this.camera.fov = newFov;
    this.camera.position.copy(this.controls.target).add(dir);
    this.updateClip();
    this.controls.update();
    this.requestRender();
  }
  isOrtho(): boolean { return this.ortho; }

  /** Clip planes that hug the model: with the narrow field of view the camera is far away, so a fixed near plane would cut it. */
  private updateClip(): void {
    const r = this.radius();
    if (this.ortho) {
      const d = this.camera.position.distanceTo(this.controls.target);
      this.camera.near = Math.max(d - 6 * r, d * 0.1);
      this.camera.far = d + 6 * r;
    } else {
      this.camera.near = Math.max(r / 1000, 0.01);
      this.camera.far = r * 100;
    }
    this.camera.updateProjectionMatrix();
  }

  /** Panels floating over the canvas: the view centre (origin, orbit target) is drawn at the centre of the part they leave free, by shifting the camera's
   *  principal point (a projection offset). The orbit target, pan, zoom and picking are untouched. Eases over ~150 ms unless `animate` is false. */
  setSafeInsets(i: Partial<SafeInsets> | null, animate = true): void {
    const next = clampInsets(i, Math.max(1, this.host.clientWidth), Math.max(1, this.host.clientHeight));
    if (sameInsets(next, this.insets)) return;
    this.insets = next;
    const to = insetShift(next);
    if (this.tween) { cancelAnimationFrame(this.tween); this.tween = null; }
    if (!animate || typeof requestAnimationFrame !== 'function' || (to.x === this.shown.x && to.y === this.shown.y)) { this.shown = to; this.applyViewOffset(); return; }
    const from = { ...this.shown }, t0 = performance.now(), ms = 150;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms), e = 1 - (1 - k) ** 3;
      const goal = insetShift(this.insets);   // the insets may change again mid-flight
      this.shown = { x: from.x + (goal.x - from.x) * e, y: from.y + (goal.y - from.y) * e };
      this.applyViewOffset();
      this.tween = k < 1 && !this.disposed ? requestAnimationFrame(step) : null;
      if (this.tween === null) { this.shown = insetShift(this.insets); this.applyViewOffset(); }
    };
    this.tween = requestAnimationFrame(step);
  }
  safeInsetsNow(): SafeInsets { return { ...this.insets }; }
  private insets: SafeInsets = { ...NO_INSETS };
  private shown = { x: 0, y: 0 };
  private tween: number | null = null;
  /** Apply the current shift to the camera: the picture moves right and down by `shown`. */
  private applyViewOffset(): void {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight), s = this.shown;
    if (s.x === 0 && s.y === 0) { if (this.camera.view?.enabled) this.camera.clearViewOffset(); }
    else this.camera.setViewOffset(w, h, -s.x, -s.y, w, h);
    this.requestRender();
    this.scheduleSketchRefresh();   // the picture moved under the dimension pills and glyphs (a panel folded or docked): place them again, every frame of the slide
  }

  resize(): void {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.dom.style.width = '100%';
    this.dom.style.height = '100%';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.applyViewOffset();
    for (const m of this.fatMaterials) m.resolution.set(w, h);
    for (const m of this.edgeMats) m.resolution.set(w, h);
    this.continuity.setResolution(w, h);
    this.hullSize();
    this.requestRender();
    this.scheduleSketchRefresh();   // pills, glyphs and the grid are placed from the screen size: re-place them after a resize
  }

  dispose(): void {
    this.stopTurntable();
    this.offTextures?.(); this.offTextures = null;
    this.offHdri?.(); this.offHdri = null;
    for (const t of this.hdris.values()) t?.dispose();
    this.hdris.clear();
    this.disposed = true;
    clearTimeout(this.studioTimer); this.studio?.dispose(); this.studio = null;
    this.freeRetired();
    this.refMeshes.dispose();
    this.continuity?.dispose();
    cancelAnimationFrame(this.raf); this.raf = 0; cancelAnimationFrame(this.flyRaf);
    if (this.tween !== null) { cancelAnimationFrame(this.tween); this.tween = null; }
    cancelAnimationFrame(this.sketchRefreshRaf); this.sketchRefreshRaf = 0; this.sketchRefreshPending = false;
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const) window.removeEventListener(t, this.onPenGuard, true);
    this.dom.removeEventListener('pointerdown', this.onTouchDown, true);
    window.removeEventListener('pointerup', this.onTouchEnd);
    window.removeEventListener('pointercancel', this.onTouchEnd);
    this.dom.removeEventListener('pointercancel', this.onCancel);
    this.dom.removeEventListener('pointerdown', this.onBoxDown, true);
    this.dom.removeEventListener('pointerdown', this.midZoomDown, true);
    window.removeEventListener('pointermove', this.midZoomMove);
    window.removeEventListener('pointerup', this.midZoomUp, true);
    window.removeEventListener('pointerup', this.onRightUp, true);
    window.removeEventListener('pointermove', this.onBoxMove);
    window.removeEventListener('pointerup', this.onBoxUp, true);
    this.dom.removeEventListener('pointerdown', this.onDown);
    this.dom.removeEventListener('pointerleave', this.onLeave);
    this.dom.removeEventListener('pointermove', this.onCursorMove);
    this.dom.removeEventListener('pointerdown', this.onCursorMove);
    this.dom.removeEventListener('pointerup', this.onCursorMove);
    window.removeEventListener('keydown', this.onSpace);
    window.removeEventListener('keyup', this.onSpace);
    this.dom.removeEventListener('wheel', this.onSketchWheel, true);
    cancelAnimationFrame(this.cursorRaf);
    this.dom.removeEventListener('dblclick', this.onDouble);
    this.dom.removeEventListener('contextmenu', this.onContext);
    this.dom.removeEventListener('pointerdown', this.onRightDown);
    this.dom.removeEventListener('pointerdown', this.onTouchGestureDown);
    this.dom.removeEventListener('pointermove', this.onTouchGestureMove);
    this.dom.removeEventListener('pointerup', this.onTouchGestureUp);
    this.dom.removeEventListener('pointercancel', this.clearLongPress);
    if (this.press?.timer) clearTimeout(this.press.timer);
    this.press = null;
    this.viewCube?.dispose();
    this.viewCube = null;
    this.cageLayer.dispose();
    this.handleLayer.dispose();
    this.triball.dispose();
    this.dom.removeEventListener('pointerup', this.onUp);
    this.dom.removeEventListener('pointermove', this.onMove);
    this.controls.dispose();
    this.sectionView.clear(); this.setMeasure(null);
    this.clearSketchOverlay();
    this.clearBody();
    this.disposeGroundGrid();
    this.underlays.dispose();   // the pictures' textures, materials and quads
    this.hoverPlane.dispose();
    this.refPlanes.dispose();
    this.scene.background = null; this.scene.environment = null;
    this.bgTexture?.dispose(); this.bgTexture = null;
    this.envTex?.dispose(); this.envTex = null;
    this.renderer.dispose();
    this.dom.remove();
  }

  // ---- internals ----

  private center(): THREE.Vector3 {
    const fb = this.framing();
    if (!fb) return new THREE.Vector3();
    const { min, max } = fb;
    return new THREE.Vector3((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
  }

  private radius(): number {
    const fb = this.framing();
    if (!fb) return 50;
    const { min, max } = fb;
    return Math.max(Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2, 1e-3);
  }

  private clearBody(): void {
    this.live?.end(); this.clearLayers();
    this.dropThreadGroup();
    this.dropFat(this.threadFocusObj); this.threadFocusObj = null;
    this.dropFat(this.hoverObj); this.hoverObj = null;
    this.dropFeatureHover();
    this.dropFat(this.selectedSketchObj); this.selectedSketchObj = null;
    this.dropFat(this.shapeHover); this.shapeHover = null;
    this.dropFat(this.edgeHighlight); this.edgeHighlight = null;
    this.dropIssueMeshes(); this.dropIssueHover();
    if (this.hiddenEdgeLines) { this.scene.remove(this.hiddenEdgeLines); this.retire(this.hiddenEdgeLines.material as THREE.Material); this.hiddenEdgeLines = null; }
    for (const gl of this.glass) { this.scene.remove(gl.mesh); gl.mesh.geometry.dispose(); this.retire(gl.mesh.material as THREE.Material); }
    this.glass = [];
    for (const o of this.own) { this.scene.remove(o.mesh); o.mesh.geometry.dispose(); this.retire(o.mesh.material as THREE.Material); }
    this.own = [];
    const bodyGeo = this.mesh?.geometry;
    for (const o of [this.mesh, this.edgeLines, this.highlight]) {
      if (!o) continue;
      this.scene.remove(o);
      o.geometry.dispose();
      this.retire(o.material as THREE.Material);
    }
    this.mesh = this.edgeLines = this.highlight = null;
    this.edgeGeoAll?.dispose(); this.edgeGeoCrease?.dispose(); this.edgeGeoAll = this.edgeGeoCrease = null;
    if (this.hull) {
      this.scene.remove(this.hull);
      if (this.hull.geometry !== bodyGeo) this.hull.geometry.dispose();   // the body's own geometry is freed above; buildGlass hands the hull a wrapper of its own when there are clear or textured bodies
      this.retire(this.hull.material as THREE.Material); this.hull = null;
    }
    this.edgeMats = [];
    this.analysis.dispose();
    this.combLines = [];
    this.baseTints = null;
    this.surfaceFaces = new Set();
    this.grouped = null;
    this.edges = [];
    this.box = null;
  }

  /** Materials taken off the scene, freed only after a frame has drawn a body again. Freeing a material at once releases its shader
   *  program when no other material uses it, so the body rebuilt next (a tab switch, a body hidden) compiled and linked the same shaders
   *  again (60 to 130 ms on a 186k-triangle part). Kept until new body materials have drawn once, they share the programs; a tab with
   *  no body in between (an empty part) keeps them too, so coming back to a part does not compile either. */
  private retired: THREE.Material[] = [];
  private retire(m: THREE.Material): void { this.retired.push(m); }
  private freeRetired(): void { if (this.retired.length) for (const m of this.retired.splice(0)) m.dispose(); }

  private ndc(x: number, y: number): THREE.Vector2 {
    const r = this.dom.getBoundingClientRect();
    return new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -(((y - r.top) / r.height) * 2 - 1));
  }

  private hit(x: number, y: number): THREE.Intersection | null {
    if (!this.mesh) return null;
    this.raycaster.setFromCamera(this.ndc(x, y), this.camera);
    if (!this.glass.length && !this.own.length) return this.raycaster.intersectObject(this.mesh, false)[0] ?? null;
    // transparent bodies are hit too, but a click on a clear one (below PICK_OPACITY) means what is behind it
    const hits = this.raycaster.intersectObjects([this.mesh, ...this.own.filter((o) => o.mesh.visible).map((o) => o.mesh), ...this.glass.filter((gl) => gl.mesh.visible).map((gl) => gl.mesh)], false);
    if (!hits.length) return null;
    const op = hits.map((h) => ({ opacity: (h.object.userData.bodyOpacity as number | undefined) ?? 1 }));
    return hits[pickThrough(op, PICK_OPACITY)];
  }

  private nameAt(h: THREE.Intersection | null): string | null {
    if (!h || !this.grouped) return null;
    return pickFace(this.grouped, h.faceIndex == null ? null : { faceIndex: h.faceIndex });
  }

  /** What a click or hover at this screen position picks: an edge within a few pixels in edge mode (hidden edges are skipped),
   *  else the face under the pointer. */
  private pickName(x: number, y: number): string | null { return this.pickAt(x, y).name; }

  /** What a click or hover picks, and of which kind. In auto pick that is the nearest corner, else edge, else face. */
  private pickAt(x: number, y: number): { name: string | null; mode: PickMode } {
    if (this.auto && !this.pickIntercept) {
      if (this.kinds.vertex) { const v = this.vertexAtScreen(x, y, this.pickTol(10)); if (v) return { name: v, mode: 'vertex' }; }
      if (this.kinds.edge) { const i = this.edgeAtScreen(x, y, this.pickTol(7)); if (i !== null) return { name: this.edges[i].key ?? `edge#${i}`, mode: 'edge' }; }
      const f = this.kinds.face || this.kinds.body ? this.nameAt(this.hit(x, y)) : null;
      if (f && !this.kinds.face) return { name: this.faceBody.get(f) ?? f, mode: 'body' };
      return { name: f, mode: 'face' };
    }
    const m = this.mode;
    if (m === 'vertex') return { name: this.vertexAtScreen(x, y, this.pickTol(12)), mode: m };
    if (m === 'edge') {
      const i = this.edgeAtScreen(x, y, this.pickTol(8));
      return { name: i === null ? null : this.edges[i].key ?? `edge#${i}`, mode: m };
    }
    const f = this.nameAt(this.hit(x, y));
    return { name: m === 'body' && f ? this.faceBody.get(f) ?? f : f, mode: m };
  }

  /** A pixel pick tolerance scaled to how big the body looks on screen (see scaledPickTol). */
  private pickTol(basePx: number): number {
    const h = this.dom.clientHeight;
    if (!h) return basePx;
    return scaledPickTol(basePx, bodyScreenPx(this.radius(), this.camera.position.distanceTo(this.controls.target), this.camera.fov, h));
  }

  /** The corner (end of an edge) within a few pixels of the pointer, not hidden behind the body. */
  private vertexAtScreen(x: number, y: number, tolPx: number): string | null {
    if (!this.edges.length) return null;
    const r = this.dom.getBoundingClientRect();
    const px = x - r.left, py = y - r.top;
    const v = new THREE.Vector3();
    let best: { p: number[]; d: number } | null = null;
    for (const e of this.edges) {
      for (const p of [e.pts[0], e.pts[e.pts.length - 1]]) {
        if (!p) continue;
        v.set(p[0], p[1], p[2]).project(this.camera);
        if (v.z > 1) continue;
        const d = Math.hypot(((v.x + 1) / 2) * r.width - px, ((1 - v.y) / 2) * r.height - py);
        if (d <= tolPx && (!best || d < best.d)) best = { p, d };
      }
    }
    if (!best) return null;
    if (this.mesh) {
      const w = new THREE.Vector3(best.p[0], best.p[1], best.p[2]);
      const dir = w.clone().sub(this.camera.position);
      const dist = dir.length();
      this.raycaster.set(this.camera.position, dir.normalize());
      const h = this.raycaster.intersectObject(this.mesh, false)[0];
      if (h && h.distance < dist - Math.max(this.radius() * 0.004, 1e-4)) return null;
    }
    return vertexName(best.p);
  }

  /** Where the last successful edgeAtScreen found its edge. */
  private edgeHitPt: THREE.Vector3 | null = null;

  /** The point an orbit about the cursor turns around: a model edge close to the pointer (the point on the edge), else the face under it, else in a
   *  sketch the sketch plane under it (so a sketch line, which is no mesh, can be orbited about too). */
  private orbitPoint(x: number, y: number): THREE.Vector3 | null {
    if (this.sketchEdit) {
      const uv = this.planeAt(x, y);
      return uv ? new THREE.Vector3(...planeToWorld(this.sketchEdit.frame as never, uv[0], uv[1])) : null;
    }
    this.edgeHitPt = null;
    if (this.edgeAtScreen(x, y, this.pickTol(7)) !== null && this.edgeHitPt) return (this.edgeHitPt as THREE.Vector3).clone();
    return this.hit(x, y)?.point.clone() ?? null;
  }

  private edgeAtScreen(x: number, y: number, tolPx: number): number | null {
    if (!this.edges.length) return null;
    const r = this.dom.getBoundingClientRect();
    const px = x - r.left, py = y - r.top;
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    let best: { i: number; d: number; t: number; j: number } | null = null;
    const toScreen = (p: number[], out: THREE.Vector3) => { out.set(p[0], p[1], p[2]).project(this.camera); out.x = ((out.x + 1) / 2) * r.width; out.y = ((1 - out.y) / 2) * r.height; };
    for (let i = 0; i < this.edges.length; i++) {
      const pts = this.edges[i].pts;
      for (let j = 0; j + 1 < pts.length; j++) {
        toScreen(pts[j], a); toScreen(pts[j + 1], b);
        if (a.z > 1 || b.z > 1) continue;                       // behind the camera
        const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
        const t = len2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / len2));
        const d = Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
        if (d <= tolPx && (!best || d < best.d)) best = { i, d, t, j };
      }
    }
    if (!best) return null;
    const ep0 = this.edges[best.i].pts[best.j], ep1 = this.edges[best.i].pts[best.j + 1];
    const w0 = new THREE.Vector3(ep0[0] + (ep1[0] - ep0[0]) * best.t, ep0[1] + (ep1[1] - ep0[1]) * best.t, ep0[2] + (ep1[2] - ep0[2]) * best.t);
    // hidden behind the body? compare the edge point's distance with the first surface the ray meets there
    if (this.mesh) {
      const dir = w0.clone().sub(this.camera.position);
      const dist = dir.length();
      this.raycaster.set(this.camera.position, dir.normalize());
      const h = this.raycaster.intersectObject(this.mesh, false)[0];
      if (h && h.distance < dist - Math.max(this.radius() * 0.004, 1e-4)) return null;
    }
    this.edgeHitPt = w0;
    return best.i;
  }

  /** Nearest sketch point within ~12 px of the cursor, else null. */
  private sketchPick(x: number, y: number, touch = false): string | null {
    const v = this.sketchEdit;
    if (!v) return null;
    const r = this.dom.getBoundingClientRect();
    const world = sketchPointWorld(v.sketch.points, v.frame as never);
    const p3 = new THREE.Vector3();
    let best: string | null = null;
    let bestD = touch ? PICK_RADIUS_TOUCH : PICK_RADIUS;
    for (const p of world) {
      p3.set(p.xyz[0], p.xyz[1], p.xyz[2]).project(this.camera);
      const px = r.left + ((p3.x + 1) / 2) * r.width;
      const py = r.top + ((1 - p3.y) / 2) * r.height;
      const d = Math.hypot(px - x, py - y);
      if (d <= bestD) { bestD = d; best = p.id; }
    }
    return best;
  }

  /** Pointer projected onto the sketch plane: [u, v], or null off-plane. */
  private planeAt(x: number, y: number): [number, number] | null {
    const v = this.sketchEdit;
    if (!v) return null;
    this.raycaster.setFromCamera(this.ndc(x, y), this.camera);
    const o = this.raycaster.ray.origin;
    const d = this.raycaster.ray.direction;
    return rayPlane([o.x, o.y, o.z], [d.x, d.y, d.z], v.frame as never);
  }

  private rightDown: { x: number; y: number; slop: number } | null = null;
  private rightHeld = false;
  private ctxPending: { x: number; y: number } | null = null;
  private onRightDown = (e: PointerEvent): void => { this.rightDown = e.button === 2 ? { x: e.clientX, y: e.clientY, slop: rightClickSlop(e.pointerType) } : null; this.rightHeld = e.button === 2; this.ctxPending = null; };
  /** A right-button release: the context menu opens only if the button did not travel (a right drag pans, it never opens the menu). */
  private onRightUp = (e: PointerEvent): void => {
    if (e.button !== 2) return;
    this.rightHeld = false;
    const pend = this.ctxPending, d = this.rightDown;
    this.ctxPending = null;
    if (pend) this.rightDown = null;
    if (pend && d && isRightClick(d, { x: e.clientX, y: e.clientY }, d.slop)) this.showContext(pend.x, pend.y);
  };
  private showContext(x: number, y: number): void {
    if (!this.opts.onContextMenu) return;
    if (this.sketchEdit) { this.opts.onContextMenu(null, x, y, 'face'); return; }   // the open sketch: the app lists the sketch's own commands
    const at = this.pickAt(x, y);
    this.opts.onContextMenu(at.name, x, y, at.mode);
  }
  /** The canvas context menu: only for a right click that did not pan. While a sketch is open nothing is picked: the app shows the sketch's menu.
   *  Some platforms send `contextmenu` on the press, so while the button is still down the menu waits for the release. */
  private onContext = (e: MouseEvent): void => {
    e.preventDefault();
    if (Date.now() - this.longPressAt < 1000) return;   // the long press below already opened the menu (a browser that also sends contextmenu)
    if (this.rightHeld) { this.ctxPending = { x: e.clientX, y: e.clientY }; return; }
    const d = this.rightDown;
    this.rightDown = null;
    if (d && !isRightClick(d, { x: e.clientX, y: e.clientY }, d.slop)) return;
    this.showContext(e.clientX, e.clientY);
  };

  /** Move the camera and its target by a screen-space drag, so the point under the pointer follows it. */
  private dragPan(dx: number, dy: number): void {
    const cam = this.camera;
    const target = this.controls.target;
    const dist = cam.position.distanceTo(target);
    const h = this.dom.clientHeight || 1;
    const perPixel = (2 * dist * Math.tan((cam.fov * Math.PI) / 360)) / h;
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 1);
    const move = right.multiplyScalar(-dx * perPixel).add(up.multiplyScalar(dy * perPixel));
    cam.position.add(move);
    target.add(move);
    this.controls.update();
    this.requestRender();
  }

  private onDown = (e: PointerEvent): void => {
    if (this.touch.multi) return;
    this.down = { x: e.clientX, y: e.clientY };
    if (this.sketchEdit && e.button === 0 && e.pointerType !== 'touch' && (e.metaKey || e.ctrlKey || this.spaceHeld)) { this.modPan = { x: e.clientX, y: e.clientY, moved: false }; this.dom.setPointerCapture(e.pointerId); }
    if (this.sketchEdit && this.sketchTool) {   // a tool is active: clicks go to the tool on release
      if ((e.pointerType === 'touch' && e.isPrimary) || e.pointerType === 'pen') {   // a finger or the pen: press shows what it would snap to, a drag sizes the shape, lifting places it
        this.touchDraw = { id: e.pointerId, x0: e.clientX, y0: e.clientY, started: false, type: e.pointerType };
        this.emitSketchPointer('press', e);
        this.emitSketchPointer('move', e);
      }
      return;
    }
    if (this.sketchEdit) {
      const id = this.sketchPick(e.clientX, e.clientY, e.pointerType === 'touch');
      if (id) {
        this.sketchDrag = id;
        this.controls.enabled = false; // orbit off while dragging a point
        this.dom.setPointerCapture(e.pointerId);
      } else if (e.button === 0 && e.pointerType !== 'touch' && !this.modPan && this.tryStartUnderlayDrag(e)) return;
      else if (e.button === 0 && e.pointerType !== 'touch') {   // a finger keeps turning the view
        const r = this.dom.getBoundingClientRect();
        this.rubber = { cx: e.clientX, cy: e.clientY, x: e.clientX - r.left, y: e.clientY - r.top, moved: false };
        this.dom.setPointerCapture(e.pointerId);
      }
    } else if (e.button === 0 && e.pointerType !== 'touch' && !this.pickIntercept && this.tryStartUnderlayDrag(e)) return;
  };
  private tryStartUnderlayDrag(e: PointerEvent): boolean {
    this.raycaster.setFromCamera(this.ndc(e.clientX, e.clientY), this.camera);
    if (!this.underlays.beginDrag(this.raycaster.ray)) return false;
    this.controls.enabled = false; this.dom.style.cursor = 'grabbing'; this.dom.setPointerCapture(e.pointerId); return true;
  }

  private onUp = (e: PointerEvent): void => {
    const d = this.down;
    this.down = null;
    if (this.touch.multi) return;   // the end of a pinch or two-finger pan
    if (this.modPan) {
      const moved = this.modPan.moved;
      this.modPan = null;
      this.dom.style.cursor = '';
      if (moved) {   // the drag was a pan: it is neither a tool click nor a rubber band
        if (this.rubber) { this.rubber = null; this.opts.onSketchBox?.({ phase: 'cancel', x0: 0, y0: 0, x1: 0, y1: 0, crossing: false, u0: 0, v0: 0, u1: 0, v1: 0, mods: { shift: false, ctrl: false, alt: false } } as never); }
        this.endSketchDrag();
        this.controls.enabled = true;
        return;
      }
    }
    if (this.underlays.dragging) {
      const ud = this.underlays.endDrag(); this.controls.enabled = true; this.dom.style.cursor = '';
      try { this.dom.releasePointerCapture(e.pointerId); } catch { /* not captured */ }
      if (ud?.moved) this.opts.onUnderlayMove?.(ud.id, ud.x, ud.y, true); return;
    }
    if (this.suppressUp) { this.suppressUp = false; return; }
    if (this.regionPick && !this.sketchEdit && d && e.button === 0 && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) {
      const uv = this.regionPlaneAt(e.clientX, e.clientY);
      if (uv && this.regionPick.tap(uv[0], uv[1])) return;
    }
    if (this.placement && !this.sketchEdit) {
      if (d && e.button === 0 && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) this.placement.tap(e.clientX, e.clientY, { alt: e.altKey });
      return;
    }
    if (this.sketchEdit && this.sketchTool) {
      const td = this.touchDraw;
      this.touchDraw = null;
      if (td && (e.pointerType === 'touch' || e.pointerType === 'pen')) { if (td.started || Math.hypot(e.clientX - td.x0, e.clientY - td.y0) < TOUCH_SLOP) this.emitSketchPointer('click', e); return; }
      if (d && e.button === 0 && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) this.emitSketchPointer('click', e);
      return;
    }
    if (this.underlays.dragging) {
      this.raycaster.setFromCamera(this.ndc(e.clientX, e.clientY), this.camera);
      const m = this.underlays.moveDrag(this.raycaster.ray); if (m) this.opts.onUnderlayMove?.(m.id, m.x, m.y, false); return;
    }
    if (this.sketchEdit && this.rubber) {
      const b = this.rubber;
      this.rubber = null;
      try { this.dom.releasePointerCapture(e.pointerId); } catch { /* not captured */ }
      if (b.moved) {
        const r = this.dom.getBoundingClientRect();
        const a = this.planeAt(b.cx, b.cy), z = this.planeAt(e.clientX, e.clientY);
        if (a && z) {
          this.opts.onSketchBox?.({ phase: 'end', x0: b.x, y0: b.y, x1: e.clientX - r.left, y1: e.clientY - r.top, crossing: e.clientX < b.cx, u0: a[0], v0: a[1], u1: z[0], v1: z[1], mods: { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey } });
          return;
        }
        this.opts.onSketchBox?.({ phase: 'cancel', x0: 0, y0: 0, x1: 0, y1: 0, crossing: false, u0: 0, v0: 0, u1: 0, v1: 0, mods: { shift: false, ctrl: false, alt: false } });
        return;
      }
      if (d && e.button === 0 && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) this.emitSketchPointer('click', e, this.opts.onSketchSelect);
      return;
    }
    if (this.sketchEdit) {
      const wasDrag = !!this.sketchDrag;
      if (!wasDrag && d && e.button === 0 && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) this.emitSketchPointer('click', e, this.opts.onSketchSelect);
      if (this.sketchDrag) {
        this.endSketchDrag();
        this.controls.enabled = true;
        this.dom.releasePointerCapture(e.pointerId);
      }
      return; // body picking stays off in sketch mode
    }
    if (e.button !== 0) return; // a right click only opens the context menu: it keeps a multi-selection
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) >= 4) return; // a drag, not a click
    const hit0 = this.hit(e.clientX, e.clientY);
    const onMesh = this.meshPicker && !this.pickIntercept && !e.altKey ? this.meshPointAt(e.clientX, e.clientY, hit0) : null;
    if (onMesh) { this.opts.onPick([onMesh], e.shiftKey || e.ctrlKey || e.metaKey, this.mode); return; }
    if (!hit0 && (this.auto || this.mode !== 'edge') && this.refPlanes.group.visible) {
      const plane = this.refPlaneUnder(e.clientX, e.clientY, e.pointerType === 'touch');
      if (plane) { this.opts.onRefPlanePick?.(plane); return; }
    }
    if (!hit0 && this.layerOn('planes') && !this.pickIntercept) {
      const pid = this.pickPlaneFeature(e.clientX, e.clientY);
      if (pid) { this.opts.onPlaneFeaturePick?.(pid, e.shiftKey || e.ctrlKey || e.metaKey); return; }
    }
    this.lastPick = hit0 ? [hit0.point.x, hit0.point.y, hit0.point.z] : null;
    if (this.pickIntercept) { this.pickIntercept(this.interceptFaces ? this.nameAt(hit0) : this.pickName(e.clientX, e.clientY), this.lastPick as [number, number, number] | null); return; }
    // Alt+click on the part selects the whole body (the placement gizmo's target); empty space still deselects
    if (e.altKey && hit0) { this.opts.onPick([BODY], false, this.mode); return; }
    const at = this.pickAt(e.clientX, e.clientY);
    this.opts.onPick(at.name ? [at.name] : [], e.shiftKey || e.ctrlKey || e.metaKey, at.mode);
  };

  /** The reference mesh point a click picks: where the ray meets a mesh in front of the body, or where nothing of the body is under the
   *  pointer (no face, and no edge or corner within a few pixels). A plane behind the mesh does not take the click. */
  private meshPointAt(x: number, y: number, bodyHit: THREE.Intersection | null): string | null {
    const ray = this.rayAt(x, y);
    const mh = ray && this.meshPicker ? this.meshPicker(ray) : null;
    if (!mh) return null;
    return (bodyHit ? mh.t < bodyHit.distance : !this.pickAt(x, y).name) ? mh.name : null;
  }

  /** The nearest drawn datum-plane feature under the pointer (its square outline is the pick area). */
  private pickPlaneFeature(cx: number, cy: number): string | null {
    if (!this.planeQuads.length) return null;
    this.raycaster.setFromCamera(this.ndc(cx, cy), this.camera);
    const ray = this.raycaster.ray;
    const V = (p: number[]) => new THREE.Vector3(p[0], p[1], p[2]);
    const out = new THREE.Vector3();
    let best: string | null = null, bt = Infinity;
    for (const { id, quad } of this.planeQuads) {
      const [a, b, c, d] = [V(quad[0]), V(quad[1]), V(quad[2]), V(quad[3])];
      for (const tri of [[a, b, c], [a, c, d]]) {
        if (ray.intersectTriangle(tri[0], tri[1], tri[2], false, out)) {
          const t = out.distanceTo(ray.origin);
          if (t < bt) { bt = t; best = id; }
        }
      }
    }
    return best;
  }

  private onMove = (e: PointerEvent): void => {
    if (this.touch.multi) return;
    if (this.modPan) {
      const m = this.modPan;
      if (!m.moved && Math.hypot(e.clientX - m.x, e.clientY - m.y) >= 4) { m.moved = true; this.dom.style.cursor = 'grabbing'; }
      if (m.moved) { this.dragPan(e.clientX - m.x, e.clientY - m.y); m.x = e.clientX; m.y = e.clientY; return; }
    }
    if (this.regionPick && !this.sketchEdit && !this.down) { const uv = this.regionPlaneAt(e.clientX, e.clientY); this.regionPick.move(uv ? uv[0] : 0, uv ? uv[1] : null); }
    if (this.placement && !this.sketchEdit) { if (!this.down) this.placement.move(e.clientX, e.clientY, { alt: e.altKey }); return; }
    if (this.sketchEdit && this.sketchTool) {
      const td = this.touchDraw;
      if (td && !td.started && Math.hypot(e.clientX - td.x0, e.clientY - td.y0) >= TOUCH_SLOP) {
        td.started = true;
        this.emitSketchPointer('dragstart', { clientX: td.x0, clientY: td.y0, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, pointerType: td.type });
      }
      this.emitSketchPointer('move', e);
      return;
    }
    if (this.underlays.dragging) {
      this.raycaster.setFromCamera(this.ndc(e.clientX, e.clientY), this.camera);
      const m = this.underlays.moveDrag(this.raycaster.ray); if (m) this.opts.onUnderlayMove?.(m.id, m.x, m.y, false); return;
    }
    if (this.sketchEdit && this.rubber) {
      const b = this.rubber;
      if (!b.moved && Math.hypot(e.clientX - b.cx, e.clientY - b.cy) >= 4) b.moved = true;
      if (b.moved) {
        const r = this.dom.getBoundingClientRect();
        this.opts.onSketchBox?.({ phase: 'move', x0: b.x, y0: b.y, x1: e.clientX - r.left, y1: e.clientY - r.top, crossing: e.clientX < b.cx, u0: 0, v0: 0, u1: 0, v1: 0, mods: { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey } });
      }
      return;
    }
    if (this.sketchEdit && !this.sketchDrag) this.emitSketchPointer('move', e, this.opts.onSketchHover);
    if (this.sketchDrag) {
      const uv = this.planeAt(e.clientX, e.clientY);
      if (uv) this.opts.onSketchMove?.(this.sketchDrag, uv[0], uv[1]);
      return;
    }
    this.hoverPending = { x: e.clientX, y: e.clientY };
    this.wake();
  };

  private frameHooks = new Set<() => void>();
  /** Call `fn` after every frame that is drawn (the camera moved, the body changed): for DOM overlays that follow a point of the model. Returns the unsubscribe function. */
  onFrame(fn: () => void): () => void { this.frameHooks.add(fn); return () => { this.frameHooks.delete(fn); }; }
  /** Where a point of the model is on screen (client pixels), and whether the point faces the camera when `normal` is given; null behind the camera or outside the depth range. */
  projectToClient(p: readonly number[], normal?: readonly number[]): { x: number; y: number; facing: boolean } | null {
    const v = new THREE.Vector3(p[0], p[1], p[2]).project(this.camera);
    if (!Number.isFinite(v.x) || v.z > 1 || v.z < -1) return null;
    const r = this.dom.getBoundingClientRect();
    const eye = this.camera.position;
    const facing = !normal || ((eye.x - p[0]) * normal[0] + (eye.y - p[1]) * normal[1] + (eye.z - p[2]) * normal[2] > 0);
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, facing };
  }

  /** Cost of what one drag step does on the main thread, for the measurement in docs/view-tools.md: rebuilds the shown body `n` times (what every handle preview does)
   *  and draws `n` frames waiting for the GPU after each. Mean milliseconds; null without a body. */
  timeRebuild(n = 20): { rebuildMs: number; frameMs: number; triangles: number } | null {
    if (!this.lastBody) return null;
    const gl = this.renderer.getContext();
    let rb = 0, fr = 0;
    this.keepView = true;
    try {
      for (let i = 0; i < n; i++) {
        const a = performance.now(); this.setBody(this.lastBody); rb += performance.now() - a;
        this.renderer.render(this.scene, this.camera); gl.finish();
        const b = performance.now(); this.renderer.render(this.scene, this.camera); gl.finish(); fr += performance.now() - b;
      }
    } finally { this.keepView = false; }
    return { rebuildMs: rb / n, frameMs: fr / n, triangles: this.lastBody.mesh.triFace.length };
  }

  /** The one entry point for "something changed, draw it": marks the frame dirty and (re)starts the loop, which stops itself when idle. */
  private requestRender(): void {
    this.dirty = true;
    this.wake();
  }
  private wake(): void {
    if (this.raf === 0 && !this.disposed) this.raf = requestAnimationFrame(this.loop);
  }

  private readonly loop = (): void => this.frame();
  private frame(): void {
    this.raf = 0;
    if (this.disposed) return;
    if (this.anim) this.stepAnim(performance.now());
    if (this.hoverPending && !this.down && !this.sketchEdit) {
      const p = this.hoverPending;
      this.hoverPending = null;
      if (this.opts.onHoverPoint) { const h = this.hit(p.x, p.y); this.opts.onHoverPoint(h ? [h.point.x, h.point.y, h.point.z] : null); }
      const name = this.pickName(p.x, p.y);
      if (name !== this.lastHover) { this.lastHover = name; this.opts.onHover(name); this.setHover(name); }
      if (this.opts.onRefPlaneHover) {
        let rp: RefPlaneId | null = null;
        if ((this.auto || this.mode !== 'edge') && this.refPlanes.group.visible && !this.pickIntercept && !this.hit(p.x, p.y)) rp = this.refPlaneUnder(p.x, p.y, false);
        this.emitRefPlaneHover(rp);
      }
    }
    if (this.dirty) {
      this.dirty = false;
      this.fixSpriteScale();
      this.sun.position.copy(this.sunOffset).applyQuaternion(this.camera.quaternion);   // the key light travels with the camera
      this.scene.environmentRotation.setFromQuaternion(this.camera.quaternion);   // the studio stays fixed to the screen, like a lit turntable
      this.sortGlass();
      const studioQ = this.studioFrameKind();
      this.applyStudioPixelRatio(studioQ === 'quality');
      const tFrame = performance.now();
      this.renderer.render(this.scene, this.camera);
      if (studioQ === 'quality' && this.mesh && this.studio) { const ms = this.studio.drawAo(this.mesh, this.camera, this.studioEpoch + this.mesh.id * 1e-6 + this.mesh.geometry.drawRange.count, tFrame); if (ms !== null) this.frameStats.quality.push(ms); if (this.studio.overBudget) this.disableStudio(); }
      if (this.mesh) this.freeRetired();
      this.cageLayer.render(this.renderer, this.camera);
      this.handleLayer.render(this.renderer);
      this.triball.render();
      this.viewCube?.render(this.camera, this.controls.target, this.live.active);
      this.frameHooks?.forEach((h) => h());
      // a capture asked for is read in this very task, while the drawing buffer still holds the frame
      if (this.captures.length) { const q = this.captures.splice(0); this.dom.toBlob((b) => { for (const r of q) r(b); }, 'image/png'); }
    }
    // idle: stop scheduling frames; everything that changes the picture goes through requestRender()
    if (this.dirty || this.anim || (this.hoverPending && !this.sketchEdit)) this.wake();
  }

  // ---- Studio render ----
  private static readonly STUDIO_IDLE_MS = 200;
  /** Opt in or out of the Studio look: a light neutral backdrop, more environment light on glossy parts, a contact shadow and (on a still view) AO. */
  setStudioRender(on: boolean): void {
    if (on === this.studioOn) return;
    this.studioOn = on;
    if (on && !this.studioOff) this.studio ??= new StudioRender(this.renderer, this.scene, this.studioBudget);
    if (!on) this.studio?.setShadowVisible(false);
    this.setLighting(this.lightPreset);
    this.applyStudioLook();
  }
  /** Edge lines of the Studio look. */
  setStudioEdges(m: StudioEdges): void { if (m === this.studioEdges) return; this.studioEdges = m; this.applyMeshLook(); }
  private applyStudioLook(): void {
    this.applyBackground();
    this.applyLayerVisibility();
    this.applyStudioNormals();
    this.applyMeshLook();
  }
  /** Smooth the flat-shaded strips of curved surfaces while Studio render is on (the kernel's own normals come back when it is off). */
  private applyStudioNormals(): void {
    const geo = this.mesh?.geometry;
    if (!geo) return;
    const attr = geo.getAttribute('normal') as THREE.BufferAttribute;
    const on = this.studioOn && !this.studioOff;
    if (on) {
      if (!this.rawNormals) this.rawNormals = attr.array as Float32Array;
      if (attr.array !== this.rawNormals) return;   // already smoothed
      geo.setAttribute('normal', new THREE.BufferAttribute(smoothNormals(geo.getAttribute('position').array as Float32Array, this.rawNormals), 3));
    } else if (this.rawNormals) {
      geo.setAttribute('normal', new THREE.BufferAttribute(this.rawNormals, 3));
      this.rawNormals = null;
    }
    this.requestRender();
  }
  isStudioRender(): boolean { return this.studioOn; }
  /** false after the frame budget turned the effect off for this session */
  studioAvailable(): boolean { return !this.studioOff; }
  private disableStudio(): void {
    this.studioOff = true; this.studio?.setShadowVisible(false);
    this.studio?.dispose(); this.studio = null;
    this.setLighting(this.lightPreset); this.applyStudioLook();
  }
  /** Where Studio render applies: a shaded, non-sectioned part in model view. */
  private studioApplies(): boolean {
    return this.studioOn && !this.studioOff && !!this.studio && !!this.mesh && !this.bodyHidden && !this.sketchEdit && !this.sectionView.active
      && (this.look.style === 'shaded' || this.look.style === 'shadedEdges') && this.analysisOpts.mode === 'off';
  }
  private camMoving(): boolean {
    return this.camActive || !!this.down || !!this.anim || performance.now() - this.lastCam < Viewport.STUDIO_IDLE_MS;
  }
  /** 'quality' on a still view, 'fast' (plain path, the contact shadow quad only) while moving, 'off' when Studio render does not apply. Arms the idle refinement. */
  private studioFrameKind(): 'off' | 'fast' | 'quality' {
    if (!this.studioApplies() || !this.studio || !this.mesh) { this.studio?.setShadowVisible(false); return 'off'; }
    const m = this.mesh;
    this.studio.bakeShadow(m, this.box, this.upAxis, m.id + '|' + m.geometry.drawRange.count);
    if (this.camMoving()) {
      clearTimeout(this.studioTimer);
      this.studioTimer = globalThis.setTimeout(() => { this.studioTimer = 0; this.requestRender(); }, Viewport.STUDIO_IDLE_MS + 20) as unknown as number;
      return 'fast';
    }
    return 'quality';
  }
  /** Pixel ratio: capped at 2 always; Studio render lets a still, refined frame go up to 3 on a hi-dpi screen (a phone) and drops back at once when the
   *  camera moves, a pointer goes down, or the frame budget has been exceeded. Only the canvas buffer changes (no render targets are rebuilt here; the
   *  AO targets keep their still-frame size), and only at those two moments. */
  private applyStudioPixelRatio(still: boolean): void {
    if (!this.studioHiRes && !this.hiResActive) return;   // the cap stays at the constructor's 2
    const dpr = window.devicePixelRatio || 1;
    const want = this.studioHiRes && still && dpr > 2 && !this.studio?.degraded ? Math.min(dpr, 3) : Math.min(dpr, 2);
    if (this.renderer.getPixelRatio() === want) return;
    if (want > 2 && !this.firstHiRes) { this.firstHiRes = true; this.studio?.skipJudge(); }   // the first frame at the larger buffer allocates it once
    this.hiResActive = want > 2;
    this.renderer.setPixelRatio(want);
    this.renderer.setSize(Math.max(1, this.host.clientWidth), Math.max(1, this.host.clientHeight), false);
  }
  private hiResActive = false;
  private firstHiRes = false;
  /** Experimental, off: on the machine measured, every canvas resize between ratio 2 and 3 stalled 45 to 280 ms (buffer reallocation), at motion start as well, which breaks the fast path. */
  private studioHiRes = false;
  setStudioHiRes(on: boolean): void { this.studioHiRes = on; this.requestRender(); }
  /** Debug aid: mean frame time in ms of `n` forced frames on the plain path and on the quality path (each waited on with finish()). */
  benchStudio(n = 20, pixelRatio?: number): { fastMs: number; qualityMs: number; fastRuns: number[]; qualityRuns: number[] } {
    const gl = this.renderer.getContext();
    const time = (quality: boolean, i: number): number => {
      this.camera.position.x += i % 2 ? 1e-3 : -1e-3;   // a hair of camera change each run: the AO cache must not hide the cost
      this.camera.updateMatrixWorld();
      this.studioEpoch++;
      const t0 = performance.now();
      this.renderer.render(this.scene, this.camera);
      if (quality && this.mesh && this.studio) { this.studio.drawAo(this.mesh, this.camera, this.studioEpoch); }
      syncGpu(gl);
      return performance.now() - t0;
    };
    const was = this.studioOn;
    const prevBudget = this.studioBudget.budgetMs; this.studioBudget.budgetMs = 1e9;   // a benchmark must not trip the budget
    const prevPr = this.renderer.getPixelRatio();
    if (pixelRatio) { this.renderer.setPixelRatio(pixelRatio); this.renderer.setSize(Math.max(1, this.host.clientWidth), Math.max(1, this.host.clientHeight), false); }
    if (!this.studio && !this.studioOff) { this.studioOn = true; this.studio = new StudioRender(this.renderer, this.scene, { budgetMs: 1e9 }); }
    const fastRuns: number[] = [], qualityRuns: number[] = [];
    this.studio?.bakeShadow(this.mesh, this.box, this.upAxis, 'bench');
    time(true, 0); time(false, 0);   // warm-up (shader compile)
    for (let i = 0; i < n; i++) fastRuns.push(time(false, i));
    for (let i = 0; i < n; i++) qualityRuns.push(time(true, i));
    this.studioOn = was; this.studioBudget.budgetMs = prevBudget;
    if (pixelRatio) { this.renderer.setPixelRatio(prevPr); this.renderer.setSize(Math.max(1, this.host.clientWidth), Math.max(1, this.host.clientHeight), false); }
    this.requestRender();
    const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
    return { fastMs: mean(fastRuns), qualityMs: mean(qualityRuns), fastRuns, qualityRuns };
  }

  private captures: Array<(b: Blob | null) => void> = [];
  /** The view as it is drawn now (a fresh frame, the canvas' own size) as a PNG; null when the browser cannot read the canvas. Used by the clip export. */
  captureFrame(): Promise<Blob | null> {
    return new Promise((resolve) => { this.captures.push(resolve); this.requestRender(); });
  }
  /** A live stream of the canvas for a MediaRecorder (null where the browser has no captureStream). */
  recordStream(fps: number): MediaStream | null {
    return typeof this.dom.captureStream === 'function' ? this.dom.captureStream(fps) : null;
  }
}
