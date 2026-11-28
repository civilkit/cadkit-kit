// The "what changed" card at the end of an agent turn (C04): the features the turn added, changed and removed, with the old and new
// values of what changed. Pure: it compares two feature lists, so the panel, the tests and an MCP reply can all use the same object.

type Feature = Record<string, unknown>;
export interface FieldChange { key: string; from?: string; to?: string }
export interface CardEntry { id: string; label: string; changes?: FieldChange[] }
export interface TurnCard {
  added: CardEntry[];
  changed: CardEntry[];
  removed: CardEntry[];
  /** The document's history length when the turn ended: Undo is only offered while the part is still there. */
  endLength: number;
  /** Which document and which last edit the turn ended on (document id and the top record's id): the length alone matches again after an Undo and a new edit. */
  endToken?: string;
}
/** What is remembered when a turn starts. */
export interface TurnMark { features: Feature[]; historyLength: number; docId?: string }

const SHOWN_FIELDS = 3;
const SKIP = new Set(['id', 'type', 'name', 'suppressed']);
const scalar = (v: unknown): string | null => (typeof v === 'number' ? String(Math.round(v * 1000) / 1000) : typeof v === 'string' && v.length <= 24 ? v : typeof v === 'boolean' ? String(v) : null);
const label = (f: Feature): string => { const n = typeof f.name === 'string' && f.name.trim() ? f.name.trim() : ''; return n ? `${n} (${String(f.type)})` : String(f.type ?? f.id); };

function fieldChanges(a: Feature, b: Feature): FieldChange[] {
  const out: FieldChange[] = [];
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (SKIP.has(k) || JSON.stringify(a[k]) === JSON.stringify(b[k])) continue;
    const from = scalar(a[k]), to = scalar(b[k]);
    out.push({ key: k, ...(from !== null ? { from } : {}), ...(to !== null ? { to } : {}) });
  }
  if (a.suppressed !== b.suppressed) out.push({ key: 'suppressed', from: String(!!a.suppressed), to: String(!!b.suppressed) });
  return out;
}

/** Compare the features before and after a turn; null when nothing changed. */
export function turnCard(before: Feature[], after: Feature[], endLength: number, endToken?: string): TurnCard | null {
  const was = new Map(before.map((f) => [String(f.id), f] as const));
  const now = new Map(after.map((f) => [String(f.id), f] as const));
  const card: TurnCard = { added: [], changed: [], removed: [], endLength, ...(endToken !== undefined ? { endToken } : {}) };
  for (const [id, f] of now) {
    const o = was.get(id);
    if (!o) { card.added.push({ id, label: label(f) }); continue; }
    if (JSON.stringify(o) === JSON.stringify(f)) continue;
    const changes = fieldChanges(o, f);
    if (changes.length) card.changed.push({ id, label: label(f), changes });
  }
  for (const [id, f] of was) if (!now.has(id)) card.removed.push({ id, label: label(f) });
  return card.added.length || card.changed.length || card.removed.length ? card : null;
}
export const shownFields = (e: CardEntry): { shown: FieldChange[]; more: number } => ({ shown: (e.changes ?? []).slice(0, SHOWN_FIELDS), more: Math.max(0, (e.changes?.length ?? 0) - SHOWN_FIELDS) });
