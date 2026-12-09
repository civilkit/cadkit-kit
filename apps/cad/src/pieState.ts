// Which pie is open: a tiny store so the command that opens it (commands.ts) and the host that draws it (PieRing.tsx) share one place.
let current: string | null = null;
let enabled = true;
const listeners = new Set<() => void>();
const emit = (): void => listeners.forEach((f) => f());

export const pieOpen = (): string | null => current;
export const piesEnabled = (): boolean => enabled;
export function subscribePie(f: () => void): () => void { listeners.add(f); return () => { listeners.delete(f); }; }
/** Turn pie menus on or off (the setting). Turning them off closes an open pie. */
export function setPiesEnabled(on: boolean): void { if (on === enabled) return; enabled = on; if (!on) current = null; emit(); }
/** Open a pie; a repeat of the same id (key auto-repeat while it is held) changes nothing. Ignored while pies are off. */
export function openPie(id: string): void { if (!enabled || current === id) return; current = id; emit(); }
export function closePie(): void { if (current) { current = null; emit(); } }
