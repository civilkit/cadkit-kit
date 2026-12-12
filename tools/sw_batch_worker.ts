// Worker behind tools/sw_batch_convert.mjs (run via vite-node, one process per file): converts one SolidWorks part (.sldprt), STEP file or
// assembly (.sldasm) the way the app's import does (files/sldprtImport.ts), writes the result and checks it by reading the written file back.
// Prints one line `@@R {json}`.
//   args: part|stp|asm <input file> <out dir> <output stem>
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createWorkerKernel } from '@ck/kernel-client/node';
import type { PartDoc } from '@ck/part-model';
import { base64Of } from '../apps/cad/src/files/stepImport';
import { partOfStep, sldprtAsPart, VOLUME_TOLERANCE, type SldprtKernel } from '../apps/cad/src/files/sldprtImport';
import { packDoc, unpackDoc } from '../apps/cad/src/files/assets';

const [op, input, outDir, stem] = process.argv.slice(2);
const ckDir = join(outDir, 'ckpart'), stepDir = join(outDir, 'step');
mkdirSync(ckDir, { recursive: true }); mkdirSync(stepDir, { recursive: true });
type Obj = Record<string, any>;
const done = (r: Obj): never => { process.stdout.write('\n@@R ' + JSON.stringify(r) + '\n'); process.exit(0); };

const kernel = await createWorkerKernel(process.env.CK_WASM!);
const k = kernel as unknown as SldprtKernel;
const volumeOf = async (tag: string): Promise<number | null> => {
  const r = await k.request({ type: 'massProps', tag });
  const v = r.ok && r.result ? (r.result as { volume?: unknown }).volume : null;
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
};
const errText = (e: unknown) => JSON.stringify(e ?? null).slice(0, 200);

/** Write a part as the app saves it (packDoc: blobs deflated into blobsZ). */
async function writePart(part: PartDoc, file: string): Promise<number> {
  const data = JSON.stringify(await packDoc(part as unknown as object), null, 1);
  writeFileSync(file, data);
  return data.length;
}

/** Read a written .ckpart back as the app opens it and regenerate it: errors, volume, body count. */
async function checkPart(file: string, tag = 'verify'): Promise<{ ok: boolean; errors: number; firstError?: string; volume: number | null; problems: number; regenMs: number; components?: number }> {
  const { doc, problems } = await unpackDoc(JSON.parse(readFileSync(file, 'utf8')));
  const t = Date.now();
  const r = await k.request({ type: 'regen', tag, part: doc, opts: { noView: true } });
  const res = (r.result ?? {}) as Obj;
  const errors = (res.errors ?? []) as unknown[];
  const volume = await volumeOf(tag);
  return { ok: !!r.ok && !r.trap, errors: errors.length, ...(errors.length ? { firstError: errText(errors[0]) } : {}), volume, problems: problems.length, regenMs: Date.now() - t, ...(Array.isArray(res.components) ? { components: res.components.length } : {}) };
}

/** Write STEP text and check it: non-empty, a STEP file, and it reads back as a body with the volume given (when given). */
async function writeStep(step: string, file: string, volume: number | null): Promise<Obj> {
  writeFileSync(file, step);
  const back = readFileSync(file, 'utf8');
  const out: Obj = { bytes: back.length, isStep: back.includes('ISO-10303-21') };
  const r = await k.request({ type: 'importStep', tag: 'stepcheck', name: stem, data: back });
  out.readBack = !!r.ok && !r.trap;
  const v = await volumeOf('stepcheck');
  out.volume = v;
  if (volume && v) out.volumeAgrees = Math.abs(v - volume) <= VOLUME_TOLERANCE * volume;
  return out;
}

const t0 = Date.now();
const base: Obj = { op, file: input.split('/').pop(), stem };

if (op === 'part') {
  const bytes = new Uint8Array(readFileSync(input));
  const r = await sldprtAsPart(k, bytes, stem);
  // the file's own solid, as read (sldprtAsPart leaves it under this tag)
  const fileVolume = await volumeOf('sldprt-file');
  base.fileVolume = fileVolume;
  if (r.ok) {
    const ck = join(ckDir, stem + '.ckpart');
    base.ckpartBytes = await writePart(r.part, ck);
    base.parts = r.parts?.map((p) => p.outcome);
    const chk = await checkPart(ck);
    base.check = chk;
    const surfaces = r.volume === 0;
    base.volumeAgrees = surfaces ? null : !!(chk.volume && fileVolume && Math.abs(chk.volume - fileVolume) <= VOLUME_TOLERANCE * fileVolume);
    if (r.history) {
      base.outcome = r.historyInfo?.complete ? 'history-complete' : 'history-partial';
      base.historyInfo = r.historyInfo;
      base.features = (r.part.features as unknown[]).length;
    } else {
      base.outcome = surfaces ? 'body-surface' : 'body';
      base.why = r.noHistory ? `no feature history (${r.noHistory.bodies || '?'} bodies)` : r.historyNote ?? 'history not used';
      // no usable history: also a STEP of the body (the STEP the part holds)
      const blobs = (r.part as unknown as { blobs?: Record<string, string> }).blobs ?? {};
      const step = Object.values(blobs).find((t) => typeof t === 'string' && t.includes('ISO-10303-21'));
      if (step) base.step = await writeStep(step, join(stepDir, stem + '.step'), surfaces ? null : fileVolume);
    }
  } else {
    base.reason = `${r.code}: ${r.message}`;
    if (r.fallback) {
      // the file was read but no part could be made from it: the STEP of the body that was read, if the kernel can write one
      const out = await k.request({ type: 'step', tag: 'sldprt-file', name: stem });
      if (out.ok && typeof out.result === 'string' && out.result.includes('ISO-10303-21')) {
        base.outcome = 'step-only';
        base.step = await writeStep(out.result, join(stepDir, stem + '.step'), fileVolume);
      } else { base.outcome = 'failed'; base.reason += '; STEP export failed too'; }
    } else base.outcome = 'failed';
  }
} else if (op === 'stp') {
  const text = readFileSync(input, 'utf8');
  const r = await k.request({ type: 'importStep', tag: 'stp-file', name: stem, data: text });
  const res = (r.result ?? {}) as Obj;
  const fileVolume = await volumeOf('stp-file');
  base.fileVolume = fileVolume;
  if (!r.ok || r.trap || !res.body) { base.outcome = 'failed'; base.reason = `the STEP file did not read: ${errText(r.error ?? r.trap ?? res.errors?.[0])}`; }
  else {
    const part = await partOfStep(text, stem, 'STEP body');
    const ck = join(ckDir, stem + '.ckpart');
    base.ckpartBytes = await writePart(part, ck);
    const chk = await checkPart(ck);
    base.check = chk;
    base.volumeAgrees = !!(chk.volume && fileVolume && Math.abs(chk.volume - fileVolume) <= VOLUME_TOLERANCE * fileVolume);
    base.outcome = 'body';
    base.why = 'STEP input: one imported body';
  }
} else if (op === 'asm') {
  // the converted parts, by the file name an assembly references (the input name without the download's date prefix)
  const index = JSON.parse(readFileSync(join(outDir, '.parts-index.json'), 'utf8')) as Record<string, { ckpart?: string; step?: string; volume: number | null }>;
  const bytes = new Uint8Array(readFileSync(input));
  const first = await k.request({ type: 'sldasmTree', data: base64Of(bytes), mates: false, asPart: true });
  const tree = (first.result ?? {}) as Obj;
  if (!first.ok || !tree.ok) done({ ...base, outcome: 'failed', reason: `sldasmTree: ${tree.code ?? ''} ${tree.reason ?? errText(first.error ?? first.trap)}`, ms: Date.now() - t0 });
  const wanted = [...new Set(((tree.part?.features ?? []) as Obj[]).map((f) => String(f.source)))];
  const parts: Record<string, unknown> = {};
  const missing: string[] = [];
  const partVol: Record<string, number | null> = {};
  for (const ref of wanted) {
    const hit = index[ref.toLowerCase()];
    if (!hit) { missing.push(ref); continue; }
    // a part that only came out as STEP goes in as that STEP (one imported body)
    const { doc } = hit.ckpart ? await unpackDoc(JSON.parse(readFileSync(hit.ckpart, 'utf8'))) : { doc: await partOfStep(readFileSync(hit.step!, 'utf8'), ref) };
    const d = doc as Obj;
    // a complete history keeps a suppressed stand-in (the whole .sldprt as base64) for when its folder is switched off: not needed inside an
    // assembly, and it is most of the size
    const feats = (d.features ?? []) as Obj[];
    const standIns = feats.filter((f) => f.type === 'importBody' && f.suppressed === true && f.replace === true);
    if (standIns.length) {
      d.features = feats.filter((f) => !standIns.includes(f));
      // only blobs no remaining feature uses (a derived part's first feature can import the same file)
      const used = new Set((d.features as Obj[]).map((f) => f.blob).filter(Boolean));
      for (const f of standIns) if (d.blobs && !used.has(f.blob)) delete d.blobs[f.blob];
    }
    delete d.viewCache; delete d.thumbnail;
    parts[ref] = d;
    partVol[ref] = hit.volume;
  }
  const r = await k.request({ type: 'sldasmTree', data: base64Of(bytes), mates: false, asPart: true, parts });
  const res = (r.result ?? {}) as Obj;
  if (!r.ok || !res.ok || !res.part) done({ ...base, outcome: 'failed', reason: `sldasmTree with parts: ${res.reason ?? errText(r.error ?? r.trap)}`, ms: Date.now() - t0 });
  const feats = res.part.features as Obj[];
  const placed = feats.filter((f) => !f.unresolved).length;
  const asm = { ...res.part, name: stem, seq: feats.length + 1 } as unknown as PartDoc;
  const ck = join(ckDir, stem + '.ckpart');
  base.ckpartBytes = await writePart(asm, ck);
  base.instances = feats.length;
  base.placed = placed;
  base.unresolved = res.unresolved;
  base.missingParts = missing;
  base.suppressedSkipped = res.suppressedSkipped;
  base.distinctParts = wanted.length;
  // expected volume: the sum of the placed instances' part volumes (surface parts count 0)
  base.expectedVolume = feats.filter((f) => !f.unresolved).reduce((s, f) => s + (partVol[String(f.source)] ?? 0), 0);
  base.check = await checkPart(ck, 'asm');
  base.outcome = placed === 0 ? 'failed' : placed === feats.length ? 'assembly-complete' : 'assembly-partial';
}
await kernel.close().catch(() => {});
done({ ...base, ms: Date.now() - t0 });
