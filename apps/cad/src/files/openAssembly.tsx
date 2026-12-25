// Opening a .SLDASM: a dialog (SldasmDialog) over the app, then the assembly as a new document.
import { signal } from '@preact/signals-core';
import { useEffect, useState } from 'preact/hooks';
import { controller } from '../appContext';
import { t } from '../i18n';
import { SldasmDialog } from './SldasmDialog';
import { importAssembly, readAssembly, type AssemblyFile } from './sldasmImport';
import { sldprtAsPart } from './sldprtImport';

export interface OpenAssemblyHost {
  pick(): Promise<Array<{ name: string; bytes?: Uint8Array }>>;
  load(text: string): Promise<unknown>;
  notify(message: string, kind?: 'info' | 'warn' | 'error'): void;
}
interface Pending { name: string; bytes: Uint8Array; files: AssemblyFile[]; host: OpenAssemblyHost }
const pending = signal<Pending | null>(null);

const asFile = (name: string, bytes: Uint8Array): AssemblyFile => ({ name, bytes: async () => bytes });

export function openAssembly(name: string, read: () => Promise<Uint8Array>, others: (() => Promise<Record<string, Uint8Array>>) | undefined, host: OpenAssemblyHost): void {
  void Promise.all([read(), others?.() ?? Promise.resolve({} as Record<string, Uint8Array>)]).then(([bytes, parts]) => {
    pending.value = { name, bytes, files: Object.entries(parts).map(([n, b]) => asFile(n, b)), host };
  });
}

const kernel = async () => {
  const k = await controller.meshSolidKernel();
  if (!k) throw new Error('the kernel is not ready');
  return k;
};

export function SldasmHost() {
  const [open, setOpen] = useState<Pending | null>(null);
  useEffect(() => pending.subscribe((v) => setOpen(v)), []);
  if (!open) return null;
  const { name, bytes, host } = open;
  return (
    <SldasmDialog
      key={name} name={name} files={open.files}
      read={async () => { try { return await readAssembly(await kernel(), bytes); } catch (e) { return { ok: false, message: (e as Error).message }; } }}
      pick={async () => (await host.pick()).map((f) => asFile(f.name, f.bytes ?? new Uint8Array()))}
      run={async (files, joints, onPart) => {
        const k = await kernel();
        const r = await importAssembly(k, bytes, files, { joints, onPart, convert: (b, n) => sldprtAsPart(k, b, n) });
        if (!r.ok) return r.message;
        await host.load(JSON.stringify(r.part));
        if (r.failed.length) host.notify(t('files.asm.failed', { name: r.name, count: r.failed.length, first: `${r.failed[0]!.file}: ${r.failed[0]!.reason}` }), 'warn');
        else if (r.missing.length) host.notify(t('files.asm.without', { name: r.name, count: r.missing.length, first: r.missing[0]! }), 'warn');
        else host.notify(t('files.asm.done', { name: r.name }));
        return null;
      }}
      onClose={() => { pending.value = null; }}
    />
  );
}
