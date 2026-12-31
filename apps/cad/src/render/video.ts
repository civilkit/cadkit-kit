// A path-traced video: a turntable round the part, or the frames of a motion study. A frame takes seconds to trace, far longer than it is
// shown for, so every frame is rendered first and then played into the browser's recorder at speed (motion/exportClip.ts writes the file).
import { ClipError, exportClip, pickMime, type ClipDeps, type ClipFormat } from '../motion/exportClip';
import type { PreviewCamera } from './rayzeePreview';

/** The traced size of a video frame: the view's shape, the long side `long` pixels, both sides even. */
export function videoSize(cw: number, ch: number, long: number): [number, number] {
  const k = long / Math.max(1, cw, ch), even = (n: number) => Math.max(64, 2 * Math.round((n * k) / 2));
  return [even(cw), even(ch)];
}
export const videoFrames = (seconds: number, fps: number): number => Math.max(2, Math.round(seconds * fps));

/** The camera turned `deg` about the up axis through its target, anticlockwise seen from above. */
export function turntableCamera(c: PreviewCamera, up: 'y' | 'z', deg: number): PreviewCamera {
  const a = (deg * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  const [i, j] = up === 'z' ? [0, 1] : [2, 0];   // the two ground axes, in right-handed order about up
  const pos = [...c.pos] as [number, number, number];
  const u = c.pos[i]! - c.target[i]!, v = c.pos[j]! - c.target[j]!;
  pos[i] = c.target[i]! + u * cos - v * sin;
  pos[j] = c.target[j]! + u * sin + v * cos;
  return { ...c, pos };
}

export interface VideoDeps extends Pick<ClipDeps, 'recorder' | 'supports' | 'decode' | 'bytes' | 'sleep' | 'save' | 'cancelled'> {
  /** Trace frame `i` and give it back as a PNG. */
  render(i: number): Promise<Blob>;
  /** Put a rendered frame on the canvas the recorder watches. */
  draw(frame: Blob): Promise<void>;
  progress?(phase: 'render' | 'write', done: number, of: number): void;
}

/** Render `frames` frames and write them as a video, GIF or PNG frames; returns the file name. */
export async function renderVideo(format: ClipFormat, name: string, frames: number, fps: number, d: VideoDeps): Promise<string> {
  if ((format === 'webm' || format === 'mp4') && !pickMime(format, d.supports)) throw new ClipError(format === 'mp4' ? 'mp4Unsupported' : 'webmUnsupported', `this browser cannot write ${format}`);
  const shots: Blob[] = [];
  for (let i = 0; i < frames; i++) {
    if (d.cancelled?.()) throw new ClipError('cancelled', 'cancelled');
    d.progress?.('render', i, frames);
    shots.push(await d.render(i));
  }
  let at = 0;
  return exportClip(format, name, {
    frames, duration: (frames - 1) / fps,
    show: async (i) => { at = i; if (format === 'webm' || format === 'mp4') await d.draw(shots[i]!); },
    capture: async () => shots[at]!,
    recorder: d.recorder, supports: d.supports, decode: d.decode, bytes: d.bytes, sleep: d.sleep, save: d.save,
    progress: (done, of) => d.progress?.('write', done, of), cancelled: d.cancelled,
  });
}
