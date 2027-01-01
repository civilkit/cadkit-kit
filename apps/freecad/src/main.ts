// The page that opens FreeCAD files (docs/fcstd.md, "The page"). Everything runs in the browser: the CAD kernel is a wasm file beside the page,
// started in a few workers; no server takes part and no file leaves the device.
import type { FcKind } from '@kit/fcstd';
import { fromDrop, fromList, type Found } from './files';
import { Lane, type Opened } from './kernel';
import { PartView, type Shown } from './part';
import { pictureOf } from './picture';
import { Queue, TOO_LONG } from './queue';
import { because, countLine, headline, type Kind, KIND_NAME, kindOf, KINDS } from './words';
import example from '../example/plate.FCStd?url';
import './page.css';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const themed = () => { const r = document.documentElement; if (r.dataset.theme !== 'dark' && r.dataset.theme !== 'light') r.dataset.theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; };
themed();

const cores = navigator.hardwareConcurrency || 4, memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 4, phone = matchMedia('(pointer: coarse)').matches;
/** Files opened at the same time: each worker takes 100 MB and more. */
const LANES = phone || memory < 4 ? 1 : cores >= 8 ? 3 : cores >= 4 ? 2 : 1;
const LIMITS = { first: 8, history: 30, solid: 120 };

interface Card { found: Found; name: string; el: HTMLLIElement; kind?: Kind; shown?: Shown; /** opens as soon as it is there */ open?: boolean }
const cards: Card[] = [], recent: Shown[] = [], KEEP = 12;
let done = 0, others = 0, only: Kind | null = null;

// ---- the grid ----
function cardOf(found: Found): Card {
  const el = document.createElement('li'), b = document.createElement('button'), pic = document.createElement('span'), name = document.createElement('strong'), kind = document.createElement('span'), why = document.createElement('span');
  const c: Card = { found, name: found.file.name.replace(/\.fcstd$/i, ''), el };
  b.type = 'button'; b.disabled = true;
  pic.className = 'pic'; kind.className = 'kind'; why.className = 'why';
  name.textContent = c.name; name.title = found.folder ? `${found.folder}/${found.file.name}` : found.file.name;
  kind.textContent = 'Opening';
  b.append(pic, name, kind, why);
  b.addEventListener('click', () => { if (c.shown) view.open(c.shown); });
  el.dataset.state = 'busy';
  el.append(b);
  return c;
}
const state = (c: Card, text: string) => { c.el.querySelector('.kind')!.textContent = text; };
function fill(c: Card, s: Shown): void {
  const [pic, , kind, why] = c.el.querySelector('button')!.children as unknown as HTMLElement[], r = s.result;
  if (c.kind === undefined) done++;
  c.shown = s; c.kind = kindOf(r);
  c.el.dataset.state = 'done'; c.el.dataset.kind = c.kind;
  c.el.querySelector('button')!.disabled = false;
  kind.textContent = headline(r); why.textContent = because(r).text;
  if (s.body) recent.push(s);
  // the 3D data of a few parts stays at hand; a part further back is built again when it is opened
  while (recent.length > KEEP) recent.shift()!.body = null;
  if (s.body) void pictureOf(s.body).then((url) => {
    if (!url) return;
    const im = document.createElement('img'), old = pic.querySelector('img');
    im.src = url; im.alt = '';
    if (old) URL.revokeObjectURL(old.src);
    pic.replaceChildren(im);
  });
  count();
}
function count(): void {
  $('count').textContent = countLine(done, cards.filter((c) => c.kind === 'none').length, cards.length, others);
  const bar = $('bar'); bar.hidden = done === cards.length; bar.querySelector('i')!.style.width = `${(100 * done) / Math.max(1, cards.length)}%`;
  const of = (k: Kind) => cards.filter((c) => c.kind === k).length;
  if (only && !of(only)) only = null;
  const chips: Array<[Kind | null, string, number]> = [[null, 'All', done], ...KINDS.map((k): [Kind, string, number] => [k, KIND_NAME[k], of(k)])];
  $('filter').replaceChildren(...chips.filter(([k, , n]) => n || !k).map(([k, text, n]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = `${text} ${n}`; b.setAttribute('aria-pressed', String(only === k));
    if (k) b.dataset.kind = k;
    b.addEventListener('click', () => { only = k; count(); $('filter').querySelector<HTMLElement>('[aria-pressed=true]')?.focus(); });
    return b;
  }));
  for (const c of cards) c.el.hidden = !!only && c.kind !== only;
}

// ---- the work ----
const failed = (name: string, reason: string): Shown['result'] => ({ kind: 'none', reason, part: { format: 'ck-part', version: 1, name, features: [], seq: 1 }, steps: [], imported: 0, drawn: 0, notFollowing: [], objects: [], params: [], sizes: [], warnings: [], imp: {} as never });
let own: Lane | null = null;
/** The kernel of the part on screen, apart from the ones that work through the files. */
const mine = (): Lane => (own ??= new Lane());
const view = new PartView(mine, (was, now) => { const c = cards.find((x) => x.shown === was); if (c) fill(c, now); });

const queue = new Queue<Card, Opened>({
  limits: LIMITS,
  worker: () => { const lane = new Lane(); return { open: (c, noHistory) => lane.open(c.found.file, noHistory), restart: () => lane.restart() }; },
  started: (c) => { if (!c.el.isConnected) $('grid').append(c.el); state(c, 'Opening'); count(); },
  postponed: (c) => state(c, 'Takes longer, the others go first'),
  done: (c, r) => {
    const s: Shown = 'failed' in r ? { name: c.name, result: failed(c.name, r.failed), body: null } : { name: c.name, ...r };
    if ('failed' in r || s.result.reason === TOO_LONG(LIMITS.history)) s.again = async () => ({ name: c.name, ...(await mine().open(c.found.file)) });
    fill(c, s);
    if (c.open) { c.open = false; view.open(s); }
  },
}, LANES);

function add(found: Found[], passed: number, open = false): void {
  others += passed;
  if (!found.length) { say(passed ? 'There is no FreeCAD file (.FCStd) among them.' : 'There is no FreeCAD file (.FCStd) in it.'); if (cards.length) count(); return; }
  $('start').hidden = true; $('list').hidden = false; $('add-more').hidden = false;
  const fresh = found.map(cardOf);
  if (open) fresh[0].open = true;
  cards.push(...fresh);
  count();
  queue.add(fresh);
}
let told: ReturnType<typeof setTimeout> | undefined;
/** A line that goes away again. */
function say(text: string): void {
  let e = document.getElementById('toast');
  if (!e) { e = document.createElement('div'); e.id = 'toast'; e.setAttribute('role', 'status'); document.body.append(e); }
  e.textContent = text; e.hidden = false;
  clearTimeout(told); told = setTimeout(() => { e.hidden = true; }, 5000);
}

// ---- files in ----
const files = $<HTMLInputElement>('pick-files'), folder = $<HTMLInputElement>('pick-folder');
for (const input of [files, folder]) input.addEventListener('change', () => { const r = fromList(input.files ?? []); input.value = ''; add(r.found, r.others); });
for (const b of document.querySelectorAll<HTMLElement>('[data-add]')) {
  // a phone has no folders to pick, and nothing to drop
  if (b.dataset.add === 'folder' && (phone || !('webkitdirectory' in folder))) b.hidden = true;
  b.addEventListener('click', () => (b.dataset.add === 'folder' ? folder : files).click());
}
if (phone) $('invite').textContent = 'Open your FreeCAD files';
$('example').addEventListener('click', () => void (async () => {
  try {
    const r = await fetch(new URL(example, document.baseURI));
    if (!r.ok) throw new Error(String(r.status));
    add([{ file: new File([await r.arrayBuffer()], 'Example plate.FCStd'), folder: '' }], 0, true);
  } catch { say('The example could not be loaded.'); }
})());
let deep = 0;
const holdsFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files');
const over = (on: boolean) => { $('over').hidden = !on || $('list').hidden; document.body.classList.toggle('over', on); };
window.addEventListener('dragenter', (e) => { if (holdsFiles(e)) { e.preventDefault(); deep++; over(true); } });
window.addEventListener('dragover', (e) => { if (holdsFiles(e)) e.preventDefault(); });
window.addEventListener('dragleave', (e) => { if (holdsFiles(e) && --deep <= 0) { deep = 0; over(false); } });
window.addEventListener('drop', (e) => { if (!e.dataTransfer || !holdsFiles(e)) return; e.preventDefault(); deep = 0; over(false); void fromDrop(e.dataTransfer).then((r) => add(r.found, r.others)); });

new MutationObserver(() => { themed(); view.theme(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
// for the check in a browser
(window as unknown as { freecadPage: unknown }).freecadPage = { cards, limits: LIMITS, add: (list: File[]) => { const r = fromList(list); add(r.found, r.others); } };
