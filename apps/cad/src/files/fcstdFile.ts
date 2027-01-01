// Opening a FreeCAD file: the import line while it is read, the part in its tab, and one notice that says what a person may rely on.
import { openFcstd, type FcKernel, type FcResult } from '@kit/fcstd';
import type { importing } from '../appContext';
import { fcstdNotice } from './fcstdNotice';
import { partNameOf } from './names';

export type ImportLine = typeof importing.value;
export interface FcstdHost {
  line(now: ImportLine): void;
  t: Parameters<typeof fcstdNotice>[2];
  transport(): Promise<FcKernel>;
  notify(text: string, level: 'info' | 'warn' | 'error'): void;
  /** the tab the import began in; `back` goes there again, false when it was closed */
  begin(): void; back(): Promise<boolean>;
  /** load the part without the general "Opened" line */
  show(part: FcResult['part']): Promise<void>;
}

export async function openFcstdFile(bytes: Uint8Array, file: string, host: FcstdHost, open: typeof openFcstd = openFcstd): Promise<void> {
  const startedAt = Date.now();
  const line = (freecad: NonNullable<ImportLine>['freecad'], phase: 'reading' | 'building' = 'reading') => host.line({ name: file, startedAt, done: 0, total: 0, abort: () => {}, phase, freecad });
  host.begin();
  line('reading');
  try {
    const r = await open(await host.transport(), bytes, partNameOf(file), { onStage: (stage) => line(stage) }), said = fcstdNotice(r, file, host.t);
    if (r.part.features.length) {
      line(true, 'building');
      if (!await host.back()) { host.notify(host.t('files.import.tabClosed', { name: file }), 'warn'); return; }
      await host.show(r.part);
    }
    host.notify(said.text, said.level);
  } finally { host.line(null); }
}
