import { t } from './i18n';

/** The status line when a sketch tool is chosen: its one-line summary (the help card's), so the hint of the tool used before never stays on
 *  screen for a tool that has no hint of its own yet (Polygon showing the Line tool's "Click the first point"). Select clears it. */
export const toolStartHint = (id: string | null): string | null => (id ? t(`help.sketch.${id}.sum`) : null);
