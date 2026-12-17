// Worker behind tools/simready_run.mjs (run via vite-node): reads file paths from stdin, one per line, and for each one runs the app's Python
// import (importPyCad) and builds the part in a kernel Session. Prints one line `@@R {json}` per program. A program that hangs is killed by the launcher.
import { createInterface } from 'node:readline';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { importPyCad, PyError, looksLikePyCad } from '../packages/pycad/src/index';

const wasmPath = process.env.CK_WASM ?? 'apps/cad/public/kernel/ck_wasm.wasm';
type KernelReq = { request: (m: unknown) => Promise<{ ok: boolean; result?: Record<string, unknown>; error?: string }> };

async function run(file: string): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = { file: basename(file) };
  const t0 = Date.now();
  let text: string;
  try { text = readFileSync(file, 'utf8'); } catch (e) { return { ...out, stage: 'read', error: String(e) }; }
  if (!looksLikePyCad(text)) return { ...out, stage: 'read', error: 'not recognised as a Python CAD program' };
  let res: ReturnType<typeof importPyCad>;
  try { res = importPyCad(text, basename(file)); }
  catch (e) {
    const msg = e instanceof PyError ? `line ${e.line}: ${e.message}` : e instanceof RangeError ? 'a function calls itself without end, or the program nests too deeply' : e instanceof Error ? e.message : String(e);
    return { ...out, stage: 'interpret', error: msg, ms: Date.now() - t0 };
  }
  const part = res.part as Record<string, unknown>;
  const feats = (part.features ?? []) as Array<{ type: string }>;
  Object.assign(out, { kind: part.kind === 'assembly' ? 'assembly' : 'part', nFeatures: feats.length, built: res.report.built.length, skipped: res.report.skipped, notes: res.report.notes, interpMs: Date.now() - t0 });
  if (!feats.length) return { ...out, stage: 'interpret', error: 'nothing in the program could be built', ms: Date.now() - t0 };
  let s: Session | null = null;
  try {
    s = await Session.open(part as unknown as PartDoc, { wasmPath });
    const k = (s as unknown as { kernel: KernelReq }).kernel;
    const tag = (s as unknown as { tag: string }).tag;
    const rr = await k.request({ type: 'regen', tag, part, opts: { noView: true } });
    const errs = Array.isArray(rr.result?.errors) ? (rr.result!.errors as unknown[]) : [];
    out.kernelErrors = errs.length;
    out.firstError = errs.length ? JSON.stringify(errs[0]).slice(0, 400) : null;
    if (!rr.ok) out.requestError = String(rr.error ?? '').slice(0, 300);
    const v = await s.validate();
    out.valid = v.ok === true;
    out.validationIssues = (v.issues ?? []).length;
    out.firstIssue = (v.issues ?? []).length ? JSON.stringify(v.issues![0]).slice(0, 300) : null;
    const f = await s.facts();
    out.volume = typeof f.volume === 'number' ? f.volume : null;
    out.faces = f.faces?.length ?? 0;
    out.box = f.box ?? null;
    out.bodies = (f as unknown as { bodies?: unknown[] }).bodies?.length ?? null;
    out.stage = 'done';
  } catch (e) { out.stage = 'kernel'; out.error = (e instanceof Error ? e.message : String(e)).slice(0, 400); }
  finally { await s?.close().catch(() => {}); }
  out.ms = Date.now() - t0;
  return out;
}

const rl = createInterface({ input: process.stdin });
for await (const line of rl) {
  const f = line.trim();
  if (!f) continue;
  let r: Record<string, unknown>;
  try { r = await run(f); } catch (e) { r = { file: basename(f), stage: 'crash', error: String(e).slice(0, 400) }; }
  process.stdout.write('@@R ' + JSON.stringify(r) + '\n');
}
process.exit(0);
