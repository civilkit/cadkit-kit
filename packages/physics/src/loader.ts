// Lazy singleton loader for @dimforge/rapier3d-compat.
// Never statically imported at app startup: Vite splits Rapier + its WASM into an async chunk fetched only when Physics runs.

export type RapierModule = typeof import('@dimforge/rapier3d-compat');

let pending: Promise<RapierModule> | null = null;
let loaded: RapierModule | null = null;

export function isRapierLoaded(): boolean {
  return loaded !== null;
}

export async function loadRapier(): Promise<RapierModule> {
  if (loaded) return loaded;
  if (!pending) {
    pending = (async () => {
      const mod = await import('@dimforge/rapier3d-compat');
      // Handle both ESM default export and namespace export shapes
      const RAPIER = ((mod as unknown as { default?: RapierModule }).default ?? mod) as RapierModule;
      await RAPIER.init();
      loaded = RAPIER;
      return RAPIER;
    })().catch((err) => {
      pending = null;
      throw err;
    });
  }
  return pending;
}
