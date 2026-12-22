// The Edit SubD actions as commands: the command search, a pie menu, a ribbon tab and the keyboard can all run them. The card (SubdPanel) and
// these commands share one set of handlers in useSubdEdit; this module is the bridge: the hook publishes `subdCmdApi` while a SubD feature is
// open for editing (null otherwise), and every command here is off, with the reason, when it is null.
import { signal } from '@preact/signals';
import type { Command } from '@kit/ui';
import { t } from '../i18n';

export type SubdCmd = 'select-loop' | 'select-ring' | 'select-creased' | 'insert-loop' | 'extrude' | 'crease' | 'uncrease' | 'delete-faces' | 'mirror-half';
export interface SubdCmdApi {
  /** why the command cannot run now (a sentence), or null when it can */
  why(c: SubdCmd): string | null;
  run(c: SubdCmd): void;
}
/** Set by useSubdEdit while a SubD feature is being edited. */
export const subdCmdApi = signal<SubdCmdApi | null>(null);

// explicit keys (the i18n scan cannot follow a built one)
const LABELS: Array<{ c: SubdCmd; group: 'Select' | 'Edit'; label: () => string }> = [
  { c: 'select-loop', group: 'Select', label: () => t('cmd.subd-select-loop') },
  { c: 'select-ring', group: 'Select', label: () => t('cmd.subd-select-ring') },
  { c: 'select-creased', group: 'Select', label: () => t('cmd.subd-select-creased') },
  { c: 'insert-loop', group: 'Edit', label: () => t('cmd.subd-insert-loop') },
  { c: 'extrude', group: 'Edit', label: () => t('cmd.subd-extrude') },
  { c: 'crease', group: 'Edit', label: () => t('cmd.subd-crease') },
  { c: 'uncrease', group: 'Edit', label: () => t('cmd.subd-uncrease') },
  { c: 'delete-faces', group: 'Edit', label: () => t('cmd.subd-delete-faces') },
  { c: 'mirror-half', group: 'Edit', label: () => t('cmd.subd-mirror-half') },
];

export const SUBD_COMMAND_IDS = LABELS.map((l) => 'subd-' + l.c);

/** The commands, always present: off with a reason until a SubD feature is open for editing. */
export function subdCommands(): Command[] {
  return LABELS.map(({ c, group, label }): Command => ({
    id: 'subd-' + c, label: label(), tab: 'SubD', group,
    enabled: () => { const a = subdCmdApi.value; return !!a && a.why(c) === null; },
    why: () => { const a = subdCmdApi.value; return a ? a.why(c) ?? undefined : t('subd.cmd.noEdit'); },
    run: () => { subdCmdApi.value?.run(c); },
  }));
}
