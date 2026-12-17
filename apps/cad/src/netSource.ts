// Which net the Control net shows for a face: the net the Freeform feature would rebuild it as (`freeformNet`), so a moved point can become a Freeform
// edit, or, when the kernel refuses that (a cylinder, a rational face, a net finer than the work bound), the face's own net (`surfaceNet`) as before.
import { FREEFORM_DEFAULTS, isRefusal, readFreeformNet, readNet, type FreeformSettings, type NetData, type NetRefusal } from './netEdit';

type Ask = (msg: { type: string; [k: string]: unknown }) => Promise<unknown>;

/** The net of `face`. Null when the kernel cannot be asked at all; a refusal when it has no net of either kind (the face's own net's refusal, which is the older and plainer one). */
export async function faceNetOf(ask: Ask, face: string, settings: FreeformSettings = FREEFORM_DEFAULTS): Promise<NetData | NetRefusal | null> {
  let why: NetRefusal | null = null;
  try {
    const r = await ask({ type: 'freeformNet', face, ...settings });
    const net = isRefusal(r) ? null : readFreeformNet(r, settings);
    if (net) return net;
    if (isRefusal(r)) why = r;   // a kernel that does not know the question answers a refusal too: the face's own net still works
  } catch { /* no freeformNet in this kernel */ }
  const r = await ask({ type: 'surfaceNet', face });
  if (isRefusal(r)) return r;
  const net = readNet(r);
  return net && why ? { ...net, freeformRefusal: why } : net;
}
