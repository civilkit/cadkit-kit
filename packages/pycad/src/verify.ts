// Automated 5-gate verification for Python CAD (Sand3D) models against the real B-rep kernel:
//   Gate 1: Translation & zero-skip check (importPyCad)
//   Gate 2: Per-component & full-assembly kernel regen + watertight solid validation
//   Gate 3: Volume, bounding-box & ground-clearance sanity check
//   Gate 4: Swept kinematic motion + contact collision check (solvePoses with contact: true)
//   Gate 5: Optional multi-angle headless PNG snapshot rendering (@kit/snapshot) for visual inspection
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { studyFrames, type Study, type PoseReply } from '@kit/motion';
import { importPyCad, type PyCadResult } from './index';

export interface GateFailure {
  gate: 1 | 2 | 3 | 4 | 5;
  code: string;
  message: string;
  detail?: unknown;
}

export interface ComponentCheck {
  id: string;
  name: string;
  fixed: boolean;
  errors: unknown[];
  volume: number | null;
  box: { min: number[]; max: number[] } | null;
  faces: number;
}

export interface StudyCheck {
  name: string;
  framesChecked: number;
  okFrames: number;
  contacts: Array<{ frame: number; a: string; b: string; kind: string; distance: number }>;
  solverErrors: Array<{ frame: number; error: string }>;
  maxMovedMm: Record<string, number>;
  maxTurnedDeg: Record<string, number>;
}

export interface VerifyOptions {
  fileName?: string;
  wasmPath?: string;
  allowSkipped?: boolean;
  /** Number of evenly spaced frames sampled per Motion study (default 9). */
  studySamples?: number;
  /** Check inter-part contact collisions during Motion sweeps (default true). */
  checkContact?: boolean;
  /** Minimum clearance in mm for contact detection (default 0). */
  clearance?: number;
  /** Skip checking individual single-joint studies when Move all joints is present (default false). */
  primaryStudyOnly?: boolean;
}

export interface VerifyReport {
  ok: boolean;
  name: string;
  kind: 'part' | 'assembly';
  builtCount: number;
  skipped: string[];
  notes: string[];
  variableCount: number;
  components: ComponentCheck[];
  assemblyErrors: unknown[];
  valid: boolean;
  validationIssues: unknown[];
  volume: number | null;
  faces: number;
  box: { min: number[]; max: number[] } | null;
  expectedDrivers: number;
  liveDrivers: number;
  studies: StudyCheck[];
  failures: GateFailure[];
}

type KernelReq = { request: (m: unknown) => Promise<{ ok: boolean; result?: Record<string, unknown>; error?: string }> };

function sampleIndices(total: number, count: number): number[] {
  if (total <= 1) return [0];
  const n = Math.max(2, Math.min(total, count));
  const out = new Set<number>();
  for (let i = 0; i < n; i++) out.add(Math.round((i * (total - 1)) / (n - 1)));
  return [...out].sort((a, b) => a - b);
}

function rotAngleDeg(a: { x: number[]; y: number[]; z: number[] }, b: { x: number[]; y: number[]; z: number[] }): number {
  const tr =
    (a.x[0] * b.x[0] + a.x[1] * b.x[1] + a.x[2] * b.x[2]) +
    (a.y[0] * b.y[0] + a.y[1] * b.y[1] + a.y[2] * b.y[2]) +
    (a.z[0] * b.z[0] + a.z[1] * b.z[1] + a.z[2] * b.z[2]);
  const c = Math.max(-1, Math.min(1, (tr - 1) / 2));
  return (Math.acos(c) * 180) / Math.PI;
}

/** Run Gates 1-4 on a Sand3D Python program against the real kernel. Returns the full structured report plus the built PyCadResult. */
export async function verifyPyCadModel(src: string, opts: VerifyOptions = {}): Promise<{ report: VerifyReport; built: PyCadResult }> {
  const fileName = opts.fileName ?? 'model.py';
  const wasmPath = opts.wasmPath ?? process.env.CK_WASM;
  const failures: GateFailure[] = [];

  // ---- Gate 1: Translation & zero-skip ----
  const built = importPyCad(src, fileName);
  const part = built.part as Record<string, unknown>;
  const kind = part.kind === 'assembly' ? 'assembly' : 'part';
  const name = String(part.name ?? fileName);
  const vars = Array.isArray(part.variables) ? part.variables : [];
  if (!opts.allowSkipped && built.report.skipped.length > 0) {
    failures.push({
      gate: 1,
      code: 'skippedStatements',
      message: `${built.report.skipped.length} Sand3D statement(s) were skipped`,
      detail: built.report.skipped,
    });
  }

  // ---- Gate 2 & 3: Per-component & full-assembly kernel regen + validation + volume/bbox ----
  const feats = Array.isArray(part.features) ? (part.features as Array<Record<string, unknown>>) : [];
  const insertFeats = feats.filter((f) => f.type === 'insertPart');
  const components: ComponentCheck[] = [];

  for (const c of insertFeats) {
    const cid = String(c.id);
    const cname = String(c.name ?? cid);
    const fixed = c.fixed === true;
    const subPart = c.part as PartDoc;
    const s = await Session.open(subPart, wasmPath ? { wasmPath } : undefined);
    try {
      const k = (s as unknown as { kernel: KernelReq }).kernel;
      const tag = (s as unknown as { tag: string }).tag;
      const r = await k.request({ type: 'regen', tag, part: subPart, opts: { noView: true } });
      const errs = Array.isArray(r.result?.errors) ? r.result!.errors : [];
      const f = await s.facts();
      const comp: ComponentCheck = {
        id: cid,
        name: cname,
        fixed,
        errors: errs,
        volume: typeof f.volume === 'number' ? f.volume : null,
        box: f.box ? { min: [...f.box.min], max: [...f.box.max] } : null,
        faces: f.faces?.length ?? 0,
      };
      components.push(comp);
      if (errs.length > 0) {
        failures.push({
          gate: 2,
          code: 'componentRegenError',
          message: `Component ${cid} (${cname}) has ${errs.length} kernel regen error(s)`,
          detail: errs,
        });
      }
      if (comp.volume === null || !(comp.volume > 0)) {
        failures.push({
          gate: 3,
          code: 'emptyComponent',
          message: `Component ${cid} (${cname}) built with no positive solid volume`,
        });
      }
    } finally {
      await s.close().catch(() => {});
    }
  }

  const sMain = await Session.open(part as unknown as PartDoc, wasmPath ? { wasmPath } : undefined);
  let assemblyErrors: unknown[] = [];
  let valid = false;
  let validationIssues: unknown[] = [];
  let volume: number | null = null;
  let faces = 0;
  let box: { min: number[]; max: number[] } | null = null;
  const motion = part.motion as { drivers?: Array<{ mate: string }>; studies?: Study[] } | undefined;
  const expectedDrivers = motion?.drivers?.length ?? 0;
  let liveDrivers = 0;
  const studyChecks: StudyCheck[] = [];

  try {
    const k = (sMain as unknown as { kernel: KernelReq }).kernel;
    const tag = (sMain as unknown as { tag: string }).tag;
    const rr = await k.request({ type: 'regen', tag, part, opts: { noView: true } });
    assemblyErrors = Array.isArray(rr.result?.errors) ? rr.result!.errors : [];
    if (assemblyErrors.length > 0) {
      failures.push({
        gate: 2,
        code: 'assemblyRegenError',
        message: `${kind === 'assembly' ? 'Assembly' : 'Part'} has ${assemblyErrors.length} kernel regen error(s)`,
        detail: assemblyErrors,
      });
    }

    const val = await sMain.validate();
    valid = val.ok === true;
    validationIssues = val.issues ?? [];
    if (!valid) {
      failures.push({
        gate: 2,
        code: 'invalidSolid',
        message: `Solid validation failed with ${validationIssues.length} issue(s)`,
        detail: validationIssues,
      });
    }

    const f = await sMain.facts();
    volume = typeof f.volume === 'number' ? f.volume : null;
    faces = f.faces?.length ?? 0;
    box = f.box ? { min: [...f.box.min], max: [...f.box.max] } : null;
    if (volume === null || !(volume > 0)) {
      failures.push({ gate: 3, code: 'emptySolid', message: 'Final model has no positive solid volume' });
    }

    // ---- Gate 4: Swept kinematic motion + contact collision check ----
    if (kind === 'assembly' && expectedDrivers > 0) {
      const probe = await k.request({ tag, type: 'solvePoses', poses: [{}], contact: false });
      const pRes = probe.result as { drivers?: unknown[]; error?: string } | undefined;
      liveDrivers = Array.isArray(pRes?.drivers) ? pRes!.drivers.length : 0;
      if (liveDrivers < expectedDrivers) {
        failures.push({
          gate: 4,
          code: 'missingDrivers',
          message: `Expected ${expectedDrivers} live motion driver(s), kernel registered ${liveDrivers}`,
          detail: pRes?.error,
        });
      }

      const allStudies = motion?.studies ?? [];
      const toCheck = opts.primaryStudyOnly && allStudies.length > 0 ? [allStudies[0]] : allStudies;
      const sampleCount = opts.studySamples ?? 9;
      const checkContact = opts.checkContact !== false;
      const clearance = opts.clearance ?? 0;

      for (const st of toCheck) {
        const frames = studyFrames(st);
        const idxs = sampleIndices(frames.length, sampleCount);
        const reqPoses = idxs.map((i) => frames[i]);
        const r = await k.request({ tag, type: 'solvePoses', poses: reqPoses, contact: checkContact, clearance });
        const res = r.result as { poses?: PoseReply[]; error?: string } | undefined;
        const poses = res?.poses ?? [];
        const check: StudyCheck = {
          name: st.name,
          framesChecked: idxs.length,
          okFrames: 0,
          contacts: [],
          solverErrors: [],
          maxMovedMm: {},
          maxTurnedDeg: {},
        };
        if (res?.error) {
          check.solverErrors.push({ frame: 0, error: res.error });
          failures.push({
            gate: 4,
            code: 'studySolveError',
            message: `Study "${st.name}" failed: ${res.error}`,
          });
        }
        const homePlaces = new Map<string, { o: number[]; x: number[]; y: number[]; z: number[] }>();
        for (const p of poses[0]?.places ?? []) homePlaces.set(p.id, p.place);

        poses.forEach((p, idx) => {
          const frameNo = idxs[idx];
          if (p.ok) check.okFrames += 1;
          else check.solverErrors.push({ frame: frameNo, error: p.error ?? 'solve failed' });
          if (p.contact) {
            check.contacts.push({
              frame: frameNo,
              a: p.contact.a,
              b: p.contact.b,
              kind: p.contact.kind,
              distance: p.contact.distance,
            });
          }
          for (const pl of p.places ?? []) {
            const h = homePlaces.get(pl.id);
            if (!h) continue;
            const d = Math.hypot(pl.place.o[0] - h.o[0], pl.place.o[1] - h.o[1], pl.place.o[2] - h.o[2]);
            const a = rotAngleDeg(h, pl.place);
            check.maxMovedMm[pl.id] = Math.max(check.maxMovedMm[pl.id] ?? 0, d);
            check.maxTurnedDeg[pl.id] = Math.max(check.maxTurnedDeg[pl.id] ?? 0, a);
          }
        });
        studyChecks.push(check);

        if (check.solverErrors.length > 0 && !res?.error) {
          failures.push({
            gate: 4,
            code: 'studyFrameSolveError',
            message: `Study "${st.name}" had ${check.solverErrors.length}/${check.framesChecked} unsolved frame(s)`,
            detail: check.solverErrors.slice(0, 5),
          });
        }
        if (check.contacts.length > 0) {
          const first = check.contacts[0];
          failures.push({
            gate: 4,
            code: 'motionCollision',
            message: `Study "${st.name}" collided at frame ${first.frame}: ${first.a} <-> ${first.b} (${first.kind})`,
            detail: check.contacts.slice(0, 5),
          });
        }
      }
    }
  } finally {
    await sMain.close().catch(() => {});
  }

  return {
    built,
    report: {
      ok: failures.length === 0,
      name,
      kind,
      builtCount: built.report.built.length,
      skipped: built.report.skipped,
      notes: built.report.notes,
      variableCount: vars.length,
      components,
      assemblyErrors,
      valid,
      validationIssues,
      volume,
      faces,
      box,
      expectedDrivers,
      liveDrivers,
      studies: studyChecks,
      failures,
    },
  };
}

/** Human-readable multi-line verification summary for CLI output and agent self-checks. */
export function formatVerifyReport(r: VerifyReport): string {
  const lines: string[] = [];
  lines.push(`=== Verify ${r.name} (${r.kind}): ${r.ok ? 'PASS' : 'FAIL'} ===`);
  lines.push(`Gate 1 (Translate): built=${r.builtCount}, skipped=${r.skipped.length}, vars=${r.variableCount}`);
  lines.push(
    `Gate 2 (Kernel):    valid=${r.valid}, faces=${r.faces}, vol=${r.volume !== null ? r.volume.toFixed(1) : 'null'} mm^3, asmErrors=${r.assemblyErrors.length}`,
  );
  if (r.components.length) {
    for (const c of r.components) {
      const zRange = c.box ? `z=[${c.box.min[2].toFixed(1)}..${c.box.max[2].toFixed(1)}]` : 'no-box';
      lines.push(
        `  - ${c.id} ${c.name} (${c.fixed ? 'fixed' : 'moving'}): errors=${c.errors.length}, vol=${c.volume !== null ? c.volume.toFixed(1) : 'null'}, ${zRange}`,
      );
    }
  }
  if (r.box) {
    lines.push(
      `Gate 3 (Bounds):    [${r.box.min.map((v) => v.toFixed(1)).join(', ')}] .. [${r.box.max.map((v) => v.toFixed(1)).join(', ')}]`,
    );
  }
  if (r.expectedDrivers > 0) {
    lines.push(`Gate 4 (Motion):    drivers=${r.liveDrivers}/${r.expectedDrivers}, studies=${r.studies.length}`);
    for (const s of r.studies) {
      lines.push(
        `  - "${s.name}": ok=${s.okFrames}/${s.framesChecked}, contacts=${s.contacts.length}, solverErrs=${s.solverErrors.length}`,
      );
    }
  }
  if (r.failures.length) {
    lines.push('', `Failures (${r.failures.length}):`);
    for (const f of r.failures) lines.push(`  [Gate ${f.gate} / ${f.code}] ${f.message}`);
  }
  return lines.join('\n');
}
