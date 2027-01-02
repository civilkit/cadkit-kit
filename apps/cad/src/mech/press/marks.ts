// What the effort curve refers to, drawn over the assembly: the driven joint, the weight and the handle.
import { t } from '../../i18n';
import type { Mark } from '../../fea/feaMarks';
import { rigidOf, type V3 } from '../suspension';
import { bodyOf, type Joints, type OnPart, type Press, type PressPoint } from './model';

export type Frame = ReadonlyArray<{ pos: number[]; rot: number[] }>;

/** The joint value the parts on screen are at: as modelled that is 0, where the range holds it. */
export const shownAt = (at: number | null, from: number, to: number): number => at ?? Math.min(to, Math.max(from, 0));

export function pressMarks(j: Joints, p: Press, points: PressPoint[], frame: Frame | null, at: number | null, up: 'y' | 'z', names: Record<string, string>): Mark[] {
  const on = (x: OnPart): V3 => {
    const k = bodyOf(j, x.component), pose = frame?.[k];
    if (!pose) return x.at;
    const m = rigidOf(pose, j.bodies[k]!.origin), q = x.at;
    return [0, 1, 2].map((i) => m.r[3 * i]! * q[0] + m.r[3 * i + 1]! * q[1] + m.r[3 * i + 2]! * q[2] + m.t[i]!) as V3;
  };
  const joint = j.joints.find((x) => x.mate === p.joint);
  const out: Mark[] = joint ? [{ kind: 'peak', key: 'joint', at: joint.at, label: names[joint.mate] ?? joint.mate }] : [];
  const above: V3 = up === 'y' ? [0, 1, 0] : [0, 0, 1], down: V3 = up === 'y' ? [0, -1, 0] : [0, 0, -1];
  if (p.weight) out.push({ kind: 'load', key: 'weight', at: on(p.weight), normal: above, dir: down, push: true, label: `${p.weight.kg} kg`, nth: 0 });
  if (p.handle) {
    const x = shownAt(at, p.from, p.to);
    const near = [...points].sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
    const label = near?.handle !== undefined ? t('press.mark.handle', { n: Math.abs(near.handle).toFixed(0) }) : near?.dead ? t('press.mark.dead') : t('press.handle');
    out.push(near?.dir ? { kind: 'load', key: 'handle', at: on(p.handle), normal: above, dir: near.dir, push: true, label, nth: 0 } : { kind: 'peak', key: 'handle', at: on(p.handle), label });
  }
  return out;
}
