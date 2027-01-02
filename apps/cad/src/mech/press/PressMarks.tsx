// The effort curve's marks over the view, while its panel is open.
import type { JSX } from 'preact';
import { app, asmState, controller, motionState, pressState } from '../../appContext';
import { isExploded } from '../../assembly/model';
import { FeaMarks } from '../../fea/MarkOverlay';
import { useSig } from '../../motion/useStore';
import { pressMarks } from './marks';

export function PressMarks(): JSX.Element | null {
  const s = useSig(() => pressState.state.value);
  const box = controller.bodyBox();
  // the marks are for this panel's pose or the assembled parts: not for another tool's pose, nor an exploded view
  if (!s.visible || !s.joints || !box || controller.rollbackCount() !== null || (s.at === null && motionState.pose.value) || isExploded(asmState.explode.value)) return null;
  const names = Object.fromEntries((controller.document()?.features ?? []).map((f) => [f.id, String((f as { name?: string }).name ?? f.id)]));
  const marks = pressMarks(s.joints, { joint: s.joint, from: s.from, to: s.to, ...(s.weight ? { weight: s.weight } : {}), ...(s.handle ? { handle: s.handle } : {}) }, s.points, s.frame, s.at, app.viewport?.getUpAxis() ?? 'z', names);
  return <FeaMarks marks={marks} size={Math.hypot(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2])}
    view={{ project: (at, normal) => app.viewport?.projectToClient(at as [number, number, number], normal as [number, number, number] | undefined) ?? null, onFrame: (fn) => app.viewport?.onFrame(fn) ?? (() => {}) }} />;
}
