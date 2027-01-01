// The stand-alone page to try pulling faces (docs/live-pull-app.md). Everything runs in the browser: the CAD kernel is a wasm file beside
// the page, started in a few workers; no server takes part.
import { Viewport, type ViewBody } from '@kit/viewport';
import { meshFromBody } from '@ck/mesh';
import { anchorOf, buildAhead, facesInView, FacePull, loadKernelModule, pairOf, Planner, PullShelf, shapeOf, startKernels, stopsOf, tidy, type PartJson, type PullDone, type PullKernels, type PullPlan, type PullState, type ReplyBody } from '@kit/live-view';
import KernelWorker from '../../../packages/live-view/src/worker?worker&inline';
import { builders, refills, type KernelAnswer } from '../../../packages/live-pull/src/index';
import { HistoryList } from './history';
import { PARTS } from './parts';
import { TodaySource } from './today';
import './page.css';

const $ = <T extends Element = HTMLElement>(id: string): T => document.getElementById(id) as unknown as T;
const coarse = matchMedia('(pointer: coarse)').matches;
const WASM = new URL('./ck_wasm.wasm', document.baseURI).href;

// ---- theme: the page's own switch when it is shown inside claude.ai, else the system's ----
const themed = () => { const r = document.documentElement; if (r.dataset.theme !== 'dark' && r.dataset.theme !== 'light') r.dataset.theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; };
themed();

let at = 0, part: PartJson = PARTS[0].json, body: ReplyBody | null = null, today = false, busy = 0;
let undo: PartJson[] = [], redo: PartJson[] = [];

/** Only what changed is written: the same text again would still make the browser lay out the page. */
const put = (el: Element, text: string) => { if (el.textContent !== text) el.textContent = text; };
const mark = (el: Element, on: boolean) => { if (el.getAttribute('aria-checked') !== String(on)) el.setAttribute('aria-checked', String(on)); };
const hint = (text: string, warn = false) => { const h = $('hint'); put(h, text); h.classList.toggle('warn', warn); };
const REST = coarse ? 'Pull a flat face with one finger. Turn the part with two, or with one beside it.' : 'Point at a flat face, then press and pull it.';

const vp = new Viewport($('view'), {
  onPick: (names) => pull.pin(names[0] ?? null),
  onHover: (name) => { if (!coarse) pull.hover(name); },
});
vp.setLighting('studio', 0.75, true);
new ResizeObserver(() => vp.resize()).observe($('view'));
new MutationObserver(() => vp.refreshTheme()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

// ---- kernels ----
let pool: Promise<PullKernels> | null = null, set: PullKernels | null = null;
function kernels(): Promise<PullKernels> {
  return (pool ??= (async () => {
    const wait = $('wait'), bar = wait.querySelector<HTMLElement>('i')!, label = wait.querySelector('span')!;
    wait.hidden = false;
    const mod = await loadKernelModule(WASM, (got, total) => { bar.style.width = `${Math.min(96, (100 * got) / (total ?? 25e6))}%`; label.textContent = `Loading the CAD kernel, ${(got / 1e6).toFixed(0)} MB`; });
    label.textContent = 'Starting';
    // a phone with eight cores has room for two builders, about 100 MB each (docs/live-pull-app.md)
    const cores = navigator.hardwareConcurrency || 4, memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 4;
    const n = coarse ? (cores >= 6 && memory >= 4 ? 2 : 1) : Math.min(3, builders());
    const ks = (set = await startKernels(mod, Array.from({ length: n }, () => new KernelWorker())));
    wait.hidden = true;
    return ks;
  })().catch((e: Error) => { $('wait').hidden = true; hint(`The CAD kernel could not start: ${e.message}`, true); throw e; }));
}

const viewBody = (b: ReplyBody): ViewBody => ({ ...(b as unknown as ViewBody), mesh: meshFromBody(b as never) });

/** The whole reply of the part on screen: the solver reads the sketches' and planes' frames from it. */
let reply: Built | null = null, planner: Planner | null = null, shelf: PullShelf | null = null;
type Built = { body: ReplyBody; errors?: Array<[string, { code?: string }]> };
async function build(doc: PartJson): Promise<Built> {
  const ks = await kernels(), ask = { type: 'regen', tag: 'pull', part: doc }, r = await ks.workers[0].request(ask);
  const res = r.result as Partial<Built> | undefined;
  if (!r.ok || !res?.body) throw new Error(r.error ?? r.trap ?? 'the part did not build');
  return res as Built;
}

async function show(doc: PartJson, fit = false): Promise<void> {
  noRow();
  const my = ++busy;
  part = doc;
  putAway();
  pull.forget();
  history.show(doc);
  buttons();
  // every worker builds it, so that each can go on from there
  for (const w of (await kernels()).workers.slice(1)) void w.request({ type: 'regen', tag: 'pull', part: doc, opts: { noView: true } });
  const b = await build(doc);
  if (my !== busy) return;
  ready(b);
  if (fit) { vp.setNavigation({ upAxis: (doc as { upAxis?: 'y' | 'z' }).upAxis ?? 'z' }); vp.requestFit(); }
  vp.setBody(viewBody(b.body));
  hint(REST);
  ahead();
}
/** The kernels stop working on the part that was on screen. */
function putAway(): void { pull.reset(); shelf?.close(); shelf = null; planner?.close(); planner = null; }
/** A part is built: the kernels start on what its pulls will need. */
function ready(b: Built): void { shelf?.close(); planner?.close(); reply = b; body = b.body; planner = new Planner(set!.pool, part, b); shelf = new PullShelf(set!.front, planner, stops); }
const faceOf = (p: PullPlan): string => (p.solver as { face: string }).face;
/** Where a finger or a mouse can stop with this plan, seen from here. */
const stops = (p: PullPlan): number[] => { const a = anchorOf(body!, faceOf(p)); return a ? stopsOf(p, vp.worldPerPixel(a), planner!.reach) : []; };

// ---- pulling ----
/** While nobody pulls, the plans of the faces in view are worked out, so a press finds them ready. */
function ahead(): void { if (body && !pull.pulling) pull.prepare(facesInView(body, vp.cameraState().pos)); }
let others = false, checks = 0;
const history = new HistoryList($('rows'));
let lastText = '';
const pull = new FacePull({
  viewport: () => vp,
  part: () => part,
  body: () => body,
  plan: (face) => planner!.plan(face),
  ahead: (faces) => void planner?.ahead(faces, () => shelf!.ahead(faces)).then(() => { if (!others && set) { others = true; void buildAhead(set.pool, PARTS.map((p) => p.json), () => true); } }),
  source: (plan) => (today ? new TodaySource(set!.workers[0], plan, (nb) => vp.setBody(viewBody(nb))) : shelf!.take(plan)),
  warm: (plan) => { if (!today) shelf!.warm(plan); },
  grabFace: () => true,
  coarse: () => coarse,
  words: { looking: 'Finding the number that moves this face' },
  say: (s) => say(s),
  onFrame: () => meterSoon(),
  ended: () => meterNow(),
  commit: async (plan, d, last) => {
    const before = part, from = reply!, b = await take(plan.docAt(d));
    if (!b) return false;
    was = { doc: before, reply: from };
    void offerRow(faceOf(plan));
    undo.push(before); redo = [];
    const compared = today || !last || last.d !== d ? null : vp.live.distanceTo(shapeOf(b)), mine = ++checks;
    vp.live.end();
    vp.setBody(viewBody(b));
    history.show(part);
    buttons();
    setTimeout(ahead, 0);                        // after the pull has let go of the old part
    const size = Math.hypot(...b.box.max.map((v, k) => v - b.box.min[k]));
    const sayCheck = (apart: number | null) => { $('check').textContent = apart === null ? 'Saved as one step.' : `Saved as one step. ${apart < size * 2e-3 ? `Checked against a full rebuild: the same shape${apart < 1e-3 ? '' : ` (curves drawn within ${apart.toPrecision(1)} mm)`}.` : `The live picture was ${apart.toPrecision(2)} mm off the full rebuild, which is what you see now.`}`; };
    $('check').textContent = compared ? 'Saved as one step. Comparing it with a full rebuild.' : 'Saved as one step.';
    void compared?.then((x) => { if (mine === checks) sayCheck(x); });
    return true;
  },
  shorter: async (plan, d) => {
    const b = await swap(plan, d);
    if (b) { const n = plan.numbers[0]; $('check').textContent = `It cannot be built that far. Saved as one step at the last place that worked${n ? `: ${n.travel ? '' : `${n.name} `}${tidy(n.at(d))} ${n.unit}` : ''}.`; }
    return b;
  },
  // the same pull with the other choice: the step before it stays the one that Undo goes back to
  instead: async (plan, d) => {
    const b = await take(plan.docAt(d));
    if (!b) return false;
    void offerRow(faceOf(plan));
    redo = [];
    vp.setBody(viewBody(b));
    history.show(part);
    buttons();
    setTimeout(ahead, 0);
    checks++;
    $('check').textContent = 'Changed over. It is still one step.';
    return true;
  },
  sayDone: (x) => sayDone(x),
});
/** One edit without a live picture to compare. */
async function swap(plan: PullPlan, d: number): Promise<boolean> {
  const before = part, from = reply!, b = await take(plan.docAt(d));
  if (!b) return false;
  was = { doc: before, reply: from };
  void offerRow(faceOf(plan));
  undo.push(before); redo = []; checks++;
  vp.setBody(viewBody(b));
  history.show(part);
  buttons();
  setTimeout(ahead, 0);
  return true;
}
/** Build this document in full and make it the part; null when it has errors the part did not have. */
async function take(doc: PartJson): Promise<ReplyBody | null> {
  const old = new Set((reply?.errors ?? []).map((e) => e[0])), built = await build(doc);
  if ((built.errors ?? []).some((e) => !old.has(e[0]))) { $('check').textContent = 'The part could not be built that way, so nothing was changed.'; return null; }
  part = doc;
  ready(built);
  return built.body;
}

/** The choice between all equal shapes and only the one under the hand: before the pull it says what will move, during it Tab changes over, after it the finished pull can still be changed over. */
function choice(pair: PullPlan[] | null, on: number, word: string, pick: (i: number) => void, busy = false): void {
  const box = $('choice');
  box.hidden = !pair;
  if (!pair) return;
  put($('choice-word'), word);
  const all = $<HTMLButtonElement>('choice-all'), one = $<HTMLButtonElement>('choice-one'), n = pair[0].count;
  put(all, `All ${n ?? 'matching'}${n && pair[0].what ? ' ' + pair[0].what : ''}`);
  [all, one].forEach((b, i) => { mark(b, i === on); b.disabled = busy; b.onclick = () => pick(i); });
}
// ---- a row of copies on the part that was pulled ----
/** After a pull that made the part longer or shorter: the row as it is, filled up at the same margin, or the same number spread out. It stays one step. */
let was: { doc: PartJson; reply: Built } | null = null, offers = 0;
function noRow(): void { offers++; $('row').hidden = true; }
async function offerRow(face: string): Promise<void> {
  noRow();
  const mine = offers, ks = set, before = was, now = { doc: part, reply: reply! };
  if (today || !ks || !before) return;
  const w = ks.workers[ks.workers.length - 1];
  const r = await refills({ face, request: (m) => w.request(m) as Promise<KernelAnswer>, before: before as never, after: now as never }).catch(() => null);
  if (mine !== offers || part !== now.doc || !r) return;
  const kept = r.count, ways = [{ text: `Keep ${kept}`, doc: now.doc }, ...r.options.map((o) => ({ text: o.kind === 'fill' ? `Fit ${o.count}` : `Spread ${o.count}`, doc: o.doc as PartJson }))];
  let on = 0;
  put($('row-word'), r.what.replace(/^./, (c) => c.toUpperCase()));
  const buttonsOf = ways.map((x, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.setAttribute('role', 'radio'); b.textContent = x.text;
    b.addEventListener('click', () => {
      if (i === on || pull.pulling) return;
      buttonsOf.forEach((q) => { q.disabled = true; });
      void take(x.doc).then((nb) => {
        if (mine !== offers) return;
        if (nb) {
          on = i; redo = []; checks++;
          vp.setBody(viewBody(nb));
          history.show(part);
          buttons();
          setTimeout(ahead, 0);
          $('check').textContent = i ? `Fitted to the new size: ${r.options[i - 1].count} ${r.what}. It is still one step.` : 'Changed back. It is still one step.';
        }
      }).finally(() => buttonsOf.forEach((q, k) => { q.disabled = false; mark(q, k === on); }));
    });
    mark(b, i === 0);
    return b;
  });
  $('row-ways').replaceChildren(...buttonsOf);
  $('row').hidden = false;
}
function sayDone(x: PullDone | null): void { choice(x?.pair ?? null, x?.chosen ?? 0, x?.busy ? 'Changing over' : 'Changed', (i) => void pull.instead(i), x?.busy); }

/** The list follows ten times a second: laying it out for every picture took longer than the picture on a slow phone. */
let listed: (() => void) | null = null;
function listSoon(s: PullState, plan: PullPlan): void {
  const now = part, first = !listed;
  listed = () => { if (part === now && pull.state) history.live(s.d ? plan.docAt(s.d) : part, s.phase === 'ready' ? [] : s.numbers); };
  if (first) setTimeout(() => { const f = listed; listed = null; f?.(); }, s.phase === 'pulling' ? 100 : 0);
}

function say(s: PullState | null): void {
  const plans = $('plans');
  if (!s) { plans.hidden = true; sayDone(pull.done); hint(REST); return; }
  if (s.phase === 'pulling') noRow();
  if (s.phase === 'fixed') { hint(s.reason ?? '', true); plans.hidden = true; return; }
  const plan = s.plans[s.chosen], pair = today ? null : pairOf(s.plans);
  // a finished pull that can still be changed over keeps the place until the next one starts
  if (!pull.done) choice(pair, pair ? pair.indexOf(plan) : 0, 'This moves', (i) => void pull.choose(s.plans.indexOf(pair![i])));
  if (s.numbers.length || s.unsure) listSoon(s, plan);
  const rest = s.plans.slice(0, 6).filter((p) => !pair?.includes(p)), names = rest.map((p) => p.label).join('|');
  if (names !== lastText || plans.hidden) {
    lastText = names;
    plans.replaceChildren(...rest.map((p) => {
      const b = document.createElement('button');
      b.type = 'button'; b.setAttribute('role', 'radio'); b.textContent = p.label; b.dataset.id = p.id;
      b.addEventListener('click', () => { const now = pull.state; if (now) void pull.choose(now.plans.findIndex((q) => q.id === p.id)); });
      return b;
    }));
  }
  plans.hidden = rest.length < (pair ? 1 : 2);
  [...plans.children].forEach((b) => mark(b, (b as HTMLElement).dataset.id === plan?.id));
  if (s.phase === 'looking' || s.unsure || (pull.waiting && s.phase === 'pulling')) hint(pull.waiting ? 'Finishing the pull as soon as its number is found. Esc calls it off' : 'Finding the number that moves this face');
  else if (s.phase === 'pulling' && s.alone) hint(`All ${s.alone.count ?? 'of them'}${s.alone.count ? ' ' + (s.alone.what ?? '') : ''} can only go ${tidy(Math.abs(s.alone.d))} mm, so from here only this one moves`, true);
  else if (s.phase === 'saving') hint('Building it in full to check');
  else if (s.picture === 'guess') hint('Drawn lighter: this shape is not checked yet', true);
  else if (s.phase === 'pulling' && s.picture === 'near') hint('Building this shape. Until then you see the nearest one that is built', true);
  else if (s.phase === 'pulling' && s.picture === 'none') hint('Building this shape. Until then you see the last one that was checked', true);
  else if (s.phase === 'pulling' && s.atEnd) hint(`This is as far as it goes: ${s.end ?? 'past this the part cannot be built'}`, true);
  else if (s.phase === 'pulling') hint(pair?.includes(plan) && !coarse ? `Let go to keep it, Esc to put it back, Tab for ${plan === pair[0] ? 'only this one' : 'all of them'}` : plan.sideEffects[0] ?? 'Let go to keep it, Esc to put it back, or type a number');
  else hint(`${plan?.moves?.length ? 'Pull it. The lit faces move along.' : 'Pull it.'}${s.plans.length > 1 && !coarse ? ' Tab picks another way.' : ''}`);
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && pull.callOff()) { e.preventDefault(); return; }
  if (e.key === 'Tab' && pull.state && pull.state.plans.length > 1 && (e.target === document.body || pull.pulling)) { e.preventDefault(); pull.next(e.shiftKey ? -1 : 1); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !pull.pulling) { e.preventDefault(); step(e.shiftKey); }
});

// A press on a flat face is a pull, from the first moment; anywhere else, and with the other buttons, it turns the view. The part often fills a
// phone, so two fingers turn it from anywhere, and one finger does on a face that nothing moves.
vp.setPressGuard((face, touch) => { const r = pull.press(face); return touch && r === 'block' && pull.state?.phase === 'fixed' ? null : r; }, () => pull.pressDone());
let turned: ReturnType<typeof setTimeout> | undefined;
$('view').addEventListener('pointerup', () => { clearTimeout(turned); turned = setTimeout(ahead, 600); });

// ---- frame counter ----
let meterDue = false;
function meterSoon(): void { if (!meterDue) { meterDue = true; setTimeout(() => { meterDue = false; meterNow(); }, 150); } }
function meterNow(): void {
  const r = pull.meter.read();
  if (!r.shown) return;
  $('m-shown').textContent = String(r.shown);
  $('m-share').textContent = `${Math.round(r.inTime * 100)}%`;
  $('m-typ').textContent = r.median < 10 ? `${r.median.toFixed(1)} ms` : `${Math.round(r.median)} ms`;
  $('m-note').textContent = `Slowest ${r.worst < 10 ? r.worst.toFixed(1) : Math.round(r.worst)} ms. From reading the pointer to handing the picture to the graphics card. The screen itself changed every ${Math.round(r.step)} ms.`;
  const bars = pull.meter.recent, svg = $<SVGSVGElement>('m-bars'), top = Math.max(33.4, ...bars);
  svg.setAttribute('viewBox', '0 0 60 100');
  svg.innerHTML = bars.map((v, i) => `<rect class="${v > 16.7 ? 'slow' : ''}" x="${i + 0.1}" width=".8" y="${100 - Math.max(3, (100 * v) / top)}" height="${Math.max(3, (100 * v) / top)}"/>`).join('') + `<line x1="0" x2="60" y1="${100 - 1670 / top}" y2="${100 - 1670 / top}" vector-effect="non-scaling-stroke"/>`;
}

// ---- buttons ----
function buttons(): void { $<HTMLButtonElement>('undo').disabled = !undo.length; $<HTMLButtonElement>('redo').disabled = !redo.length; }
function step(forward: boolean): void {
  const from = forward ? redo : undo, to = forward ? undo : redo, doc = from.pop();
  if (!doc) return;
  to.push(part);
  checks++;
  $('check').textContent = '';
  void show(doc);
}
$('undo').addEventListener('click', () => step(false));
$('redo').addEventListener('click', () => step(true));
$('fit').addEventListener('click', () => vp.fit());
const mode = (t: boolean) => { today = t; $('mode-live').setAttribute('aria-checked', String(!t)); $('mode-today').setAttribute('aria-checked', String(t)); pull.reset(); pull.forget(); };
$('mode-live').addEventListener('click', () => mode(false));
$('mode-today').addEventListener('click', () => mode(true));

function open(i: number): void {
  at = i; undo = []; redo = [];
  [...$('parts').children].forEach((b, k) => b.setAttribute('aria-pressed', String(k === at)));
  $('part-name').textContent = PARTS[i].title;
  checks++;
  $('check').textContent = '';
  hint('Building the part');
  vp.setLook({ style: 'shadedEdges', ghostOpacity: 0.4, appearance: { color: PARTS[i].color, material: PARTS[i].material } });
  void show(structuredClone(PARTS[i].json), true).catch((e: Error) => hint(e.message, true));
}
$('parts').replaceChildren(...PARTS.map((p, i) => {
  const b = document.createElement('button'), s = document.createElement('span');
  b.type = 'button';
  if (p.thumb) { const im = document.createElement('img'); im.src = p.thumb; im.alt = ''; b.append(im); }
  s.textContent = p.title;
  b.append(s);
  b.addEventListener('click', () => open(i));
  return b;
}));
open(0);
// for the recorded tests
(window as unknown as { tryPage: unknown }).tryPage = { pull, vp, part: () => part, body: () => body, anchor: anchorOf, kernels: () => set, planner: () => planner, shelf: () => shelf };
