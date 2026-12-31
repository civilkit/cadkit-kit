// Ribbon and palette commands for surface analysis (Evaluate tab). Pure: the store comes in as `AnalysisActions`.
import { wireMeshOpen } from './wireMesh/state';
import type { Command } from '@kit/ui';
import type { AnalysisMode } from '@kit/viewport';
import { t } from './i18n';

export interface AnalysisActions {
  mode(): AnalysisMode;
  toggleMode(m: Exclude<AnalysisMode, 'off'>): void;
  comb(): boolean;
  toggleComb(): void;
  /** The continuity check (G1/G2 between faces): shown or not, and switch it. */
  continuity?: { on(): boolean; toggle(): void };
  /** The control net of the picked face and the curvature of a dragged point: shown or not, and switch it. */
  net?: { on(): boolean; toggle(): void };
  /** The Stress panel (linear static analysis): open or not, and switch it. */
  stress?: { on(): boolean; toggle(): void };
  /** Whether there is anything to analyse (a body on screen). */
  hasBody(): boolean;
}

export const ANALYSIS_COMMANDS: Array<{ id: string; mode: Exclude<AnalysisMode, 'off'>; keys?: string }> = [
  { id: 'analysis-zebra', mode: 'zebra', keys: 'Alt+Z' },
  { id: 'analysis-gaussian', mode: 'gaussian' },
  { id: 'analysis-mean', mode: 'mean' },
  { id: 'analysis-draft', mode: 'draft', keys: 'Alt+D' },
];

export function analysisCommands(a: AnalysisActions): Command[] {
  const cmds: Command[] = ANALYSIS_COMMANDS.map((c): Command => ({
    id: c.id, label: t('cmd.' + c.id), tab: 'Evaluate', group: 'Surface analysis', ...(c.keys ? { keys: c.keys } : {}), tip: t('tip.' + c.id),
    enabled: a.hasBody, pressed: () => a.mode() === c.mode, run: () => a.toggleMode(c.mode),
  }));
  cmds.push({ id: 'analysis-comb', label: t('cmd.analysis-comb'), tab: 'Evaluate', group: 'Surface analysis', keys: 'Alt+C', tip: t('tip.analysis-comb'), enabled: a.hasBody, pressed: a.comb, run: a.toggleComb });
  if (a.continuity) { const c = a.continuity; cmds.push({ id: 'analysis-continuity', label: t('cmd.analysis-continuity'), tab: 'Evaluate', group: 'Surface analysis', tip: t('tip.analysis-continuity'), enabled: a.hasBody, pressed: c.on, run: c.toggle }); }
  if (a.net) { const n = a.net; cmds.push({ id: 'analysis-net', label: t('cmd.analysis-net'), tab: 'Evaluate', group: 'Surface analysis', tip: t('tip.analysis-net'), enabled: a.hasBody, pressed: n.on, run: n.toggle }); }
  cmds.push({ id: 'wire-mesh', label: t('cmd.wire-mesh'), tab: 'Evaluate', group: 'Surface analysis', tip: t('tip.wire-mesh'), keywords: 'mesh former drape fabric wireframe weldmesh blank', enabled: a.hasBody, pressed: () => wireMeshOpen.value, run: () => { wireMeshOpen.value = !wireMeshOpen.value; } });
  if (a.stress) { const s = a.stress; cmds.push({ id: 'analysis-stress', label: t('cmd.analysis-stress'), tab: 'Evaluate', group: 'Simulate', tip: t('tip.analysis-stress'), enabled: a.hasBody, pressed: s.on, run: s.toggle }); }
  return cmds;
}
