// Makes the video the Rendering properties panel asked for, with Photo preview's own tracer: each frame shows on screen as it is traced.
import type { MeshBody } from '@kit/io';
import { browserBytes, browserDecode, browserSleep, ClipError, type Recorder } from '../motion/exportClip';
import type { MotionStore } from '../motion/store';
import { focusDepth } from './depthOfField';
import { videoProgress, type PhotoSettings, type VideoRequest } from './photoSettings';
import type { PreviewCamera, RayzeePreview } from './rayzeePreview';
import { renderInputOf } from './renderInput';
import { renderVideo, turntableCamera, videoFrames } from './video';

export interface FilmHost {
  preview: RayzeePreview;
  /** The bodies and environment as the view has them now (at the pose being shown). */
  scene(): Promise<{ textured: MeshBody[]; environment?: string; ground: { floorShadow: boolean; groundProjection?: { level: number; height: number; radius: number } } }>;
  cam: PreviewCamera;
  up: 'y' | 'z';
  width: number;
  height: number;
  name: string;
  settings: PhotoSettings;
  modelKey: string;
  focusAt: [number, number, number] | null;
  motion: Pick<MotionStore, 'studyFrames' | 'set'>;
  save(name: string, data: Uint8Array, mime: string): Promise<void>;
  cancelled(): boolean;
}

/** A recorder on a canvas of its own, fed one finished frame at a time. */
function canvasRecorder(width: number, height: number): { draw(frame: Blob): Promise<void>; recorder(mime: string): Recorder | null } {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  return {
    async draw(frame) { const bmp = await createImageBitmap(frame); canvas.getContext('2d')?.drawImage(bmp, 0, 0, width, height); bmp.close(); },
    recorder(mime) {
      if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) return null;
      const r = new MediaRecorder(canvas.captureStream(30), { mimeType: mime, videoBitsPerSecond: 12_000_000 });
      const out: Recorder = { ondata: null, onstop: null, start: () => r.start(250), stop: () => r.stop() };
      r.ondataavailable = (e) => { if (e.data.size) out.ondata?.(e.data); };
      r.onstop = () => out.onstop?.();
      return out;
    },
  };
}

export async function filmVideo(req: VideoRequest, h: FilmHost): Promise<string> {
  const study = req.source === 'motion' ? await h.motion.studyFrames() : null;
  if (req.source === 'motion' && !study) throw new ClipError('noFrames', 'the study has no frames');
  const frames = videoFrames(study ? study.duration : req.seconds, req.fps);
  const s = h.settings;
  let still: Awaited<ReturnType<FilmHost['scene']>> | null = null, groundY: number | null = null;
  const canvas = canvasRecorder(h.width, h.height);
  try {
    return await renderVideo(req.format, study ? study.name : `${h.name}-turntable`, frames, req.fps, {
      render: async (i) => {
        const turn = study ? 0 : (360 * i) / frames;
        const cam = study ? h.cam : turntableCamera(h.cam, h.up, turn);
        if (study) { h.motion.set(study.poses[Math.round((i * (study.poses.length - 1)) / (frames - 1))] ?? null); still = await h.scene(); }
        else still ??= await h.scene();
        const input = renderInputOf(still.textured, cam, h.up, { width: h.width, height: h.height }, h.name);
        if (!input) throw new ClipError('noFrames', 'there is nothing to render');
        groundY ??= input.box.min[2] / 1000;   // the floor stays where the first frame put it
        await h.preview.render({
          glb: input.glb, camera: cam, up: h.up, width: h.width, height: h.height, offset: [0, 0], groundY,
          modelKey: study ? `${h.modelKey}:frame${i}` : `${h.modelKey}:video`, samples: s.spp, finalOnly: true, look: s.look,
          exposure: 2 ** s.exposureEv, envIntensity: s.envIntensity, backdropBlur: s.backdropBlur, ...still.ground, envRotation: -turn,
          ...(s.dof ? { lens: { blur: s.dofBlur, focusMm: focusDepth(cam, h.focusAt) } } : {}),
          ...(still.environment ? { environment: still.environment } : {}),
        });
        const png = await h.preview.framePng();
        if (!png) throw new ClipError('noCanvas', 'a frame could not be rendered');
        return new Blob([png as unknown as BlobPart], { type: 'image/png' });
      },
      draw: canvas.draw, recorder: canvas.recorder,
      supports: (m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m),
      decode: browserDecode, bytes: browserBytes, sleep: browserSleep, save: h.save,
      progress: (phase, done, of) => { videoProgress.value = { phase, done, of }; }, cancelled: h.cancelled,
    });
  } finally { if (study) h.motion.set(null); }
}
