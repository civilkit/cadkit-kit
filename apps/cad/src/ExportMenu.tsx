import { useEffect, useRef } from 'preact/hooks';
import { CheckField, EditorSection, FieldRow, Icon, SegField, SelectField, Tip, type Command, numberAttrs } from '@kit/ui';
import { t } from './i18n';
import { REF_MESH_EXPORTS, type RefMeshExport } from './meshes/meshExport';

export type MeshQuality = 'coarse' | 'normal' | 'fine';
export const MESH_QUALITIES: MeshQuality[] = ['coarse', 'normal', 'fine'];

/** The groups of the Export menu, in order, and the commands in each (a command not listed goes under Other). Users of other CAD
 *  tools look for the kind of file first (a CAD exchange file, a mesh, a drawing), so the list is grouped by that, not one long run. */
export const EXPORT_GROUPS: ReadonlyArray<readonly [group: string, ids: readonly string[]]> = [
  ['cad', ['export-step']],
  ['mesh', ['export-stl', 'export-stl-ascii', 'export-stl-bodies', 'export-obj', 'export-3mf', 'export-glb', 'export-usdz']],
  ['print', ['print-plate']],
  ['share', ['export-html', 'export-render']],
  ['drawing', ['export-dxf-sketch', 'export-dxf-views']],
  ['other', ['export-urdf', 'export-script']],
];
const groupOf = (id: string): string => EXPORT_GROUPS.find(([, ids]) => ids.includes(id))?.[0] ?? 'other';

/** The top bar's Export button and its list of formats. The list is the export commands themselves (so the menu, the
 *  ribbon and the command search never disagree); a format that cannot run now is shown disabled with the reason. The mesh options
 *  (tolerance, visible bodies, reference meshes) are one folded section under the list: they apply to every mesh format. */
export function ExportMenu(p: { items: Command[]; open: boolean; onOpenChange(open: boolean): void; keys?: string; disabled?: boolean; /** "Only visible bodies" for the mesh formats; absent: no such row. */ visibleOnly?: { on: boolean; onChange(on: boolean): void }; /** Mesh tolerance for the mesh formats: a preset, and an absolute chord height in mm typed as text (empty: the preset's). Absent: no such rows. */ meshQuality?: { quality: MeshQuality; chord: string; onQuality(q: MeshQuality): void; onChord(text: string): void }; /** Whether the part's shown reference meshes go into the mesh formats. Absent (a part with no reference mesh): no such row. */ refMeshes?: { value: RefMeshExport; onChange(v: RefMeshExport): void } }) {
  const box = useRef<HTMLDivElement>(null);
  const { open, onOpenChange } = p;
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) onOpenChange(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onOpenChange(false); };
    addEventListener('mousedown', away);
    addEventListener('keydown', esc);
    return () => { removeEventListener('mousedown', away); removeEventListener('keydown', esc); };
  }, [open, onOpenChange]);
  const groups = EXPORT_GROUPS.map(([g]) => [g, p.items.filter((c) => groupOf(c.id) === g)] as const).filter(([, cs]) => cs.length);
  const q = p.meshQuality, chord = q?.chord.trim() ?? '';
  const summary = [q ? (chord ? `${chord} mm` : t(`export.quality.${q.quality}`)) : null, p.visibleOnly?.on ? t('export.sum.visible') : null, p.refMeshes?.value === 'included' ? t('export.sum.refs') : null].filter(Boolean).join(' · ');
  return (
    <div class="export-menu" ref={box}>
      <Tip label={t('cmd.export')} keys={p.keys} side="bottom">
        <button class="rb-btn tb-icon" aria-label={t('cmd.export')} aria-haspopup="menu" aria-expanded={open} disabled={p.disabled} onClick={() => onOpenChange(!open)}>
          <Icon name="export" size={18} />
        </button>
      </Tip>
      {open ? (
        <div class="export-pop" role="menu" aria-label={t('cmd.export')}>
          {groups.map(([g, cs]) => (
            <div key={g} class="export-group" role="group" aria-label={t(`export.group.${g}`)}>
              <div class="export-head" aria-hidden="true">{t(`export.group.${g}`)}</div>
              {cs.map((c) => {
                const off = c.enabled ? !c.enabled() : false;
                return (
                  <button key={c.id} role="menuitem" class="export-row" disabled={off} title={off ? c.why?.() : undefined} onClick={() => { onOpenChange(false); c.run(); }}>
                    <Icon name={c.id} size={16} />
                    <span>{t(`export.menu.${c.id}`, undefined, c.label)}</span>
                  </button>
                );
              })}
            </div>
          ))}
          {q || p.visibleOnly || p.refMeshes ? (
            <div class="export-opts fedit">
              <EditorSection id="export.mesh" title={t('export.meshOptions')} summary={summary} defaultClosed help={t('export.meshOptions.help')}>
                {q ? <SegField name="quality" label={t('export.quality')} value={q.quality} choices={MESH_QUALITIES} text={(v) => t(`export.quality.${v}`)} onChange={q.onQuality} /> : null}
                {q ? (
                  <FieldRow label={t('export.chord')} name="chord" title={t('export.chord.tip')}>
                    <span class="fedit-inline">
                      <input {...numberAttrs('positive')} type="text" data-pref="exportChord" aria-label={t('export.chord')} placeholder={t('export.chordAuto')} value={q.chord} onInput={(e) => q.onChord((e.currentTarget as HTMLInputElement).value)} />
                      <span class="fedit-unit">mm</span>
                    </span>
                  </FieldRow>
                ) : null}
                {p.visibleOnly ? <CheckField name="visibleOnly" label={t('export.visibleOnly')} value={p.visibleOnly.on} onChange={p.visibleOnly.onChange} /> : null}
                {p.refMeshes ? <SelectField name="refMeshes" label={t('export.refMeshes')} value={p.refMeshes.value} options={REF_MESH_EXPORTS.map((v) => [v, t(`export.refMeshes.${v}`)])} onChange={(v) => p.refMeshes!.onChange(v as RefMeshExport)} /> : null}
              </EditorSection>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
