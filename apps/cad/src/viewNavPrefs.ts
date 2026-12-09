// The view cube's own settings, shared by the arrow ring and the view menu: the step of an arrow (all six turn by the same angle),
// the cube's size and whether the roll arrows show. Kept in this browser under the keys the ring has always used.
import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { DEFAULT_STEP, sanitizeStep } from '@kit/viewport';
import { safeStorage } from '@kit/platform';

const STEP_KEY = 'cad.viewnav.step', SIZE_KEY = 'cad.viewnav.size', GROUPS_KEY = 'cad.viewnav.groups', ARROWS_KEY = 'cad.viewnav.arrows';
/** The cube's size as a percentage of the standard one (the arrows keep their size and stay round it). */
export const CUBE_SIZES = [75, 100, 125, 150] as const;
export const sanitizeCubeSize = (n: number): number => (CUBE_SIZES as readonly number[]).includes(n) ? n : 100;

/** The groups an older release let the user switch off one by one; only roll survives as a setting. Read once to keep roll off for anyone who turned it off. */
export type NavGroup = 'yaw' | 'pitch' | 'roll' | 'home';
export const NAV_GROUPS: NavGroup[] = ['yaw', 'pitch', 'roll', 'home'];
export const defaultGroups = (phone: boolean): NavGroup[] => (phone ? ['yaw'] : [...NAV_GROUPS]);
export const parseGroups = (raw: string | null): NavGroup[] | null => raw === null ? null : NAV_GROUPS.filter((g) => raw.split(',').includes(g));
export function loadGroups(phone: boolean): NavGroup[] {
  return parseGroups(safeStorage.get(GROUPS_KEY)) ?? (safeStorage.get(ARROWS_KEY) === '0' ? [] : defaultGroups(phone));
}

export const navStep = signal(sanitizeStep(Number(safeStorage.get(STEP_KEY) ?? DEFAULT_STEP)));
export const cubeSize = signal(sanitizeCubeSize(Number(safeStorage.get(SIZE_KEY) ?? 100)));
export const rollArrows = signal(loadGroups(false).includes('roll'));

export const setNavStep = (n: number): void => { navStep.value = sanitizeStep(n); safeStorage.set(STEP_KEY, String(navStep.value)); };
export const setCubeSize = (n: number): void => { cubeSize.value = sanitizeCubeSize(n); safeStorage.set(SIZE_KEY, String(cubeSize.value)); };
export const setRollArrows = (on: boolean): void => {
  rollArrows.value = on;
  const g = NAV_GROUPS.filter((x) => (x === 'roll' ? on : (parseGroups(safeStorage.get(GROUPS_KEY)) ?? NAV_GROUPS).includes(x)));
  safeStorage.set(GROUPS_KEY, g.join(','));
};

/** A signal's value as component state (reading `.value` in render alone did not rerender in the tests). */
export function useSig<T>(s: { value: T; peek(): T; subscribe(fn: (v: T) => void): () => void }): T {
  const [v, set] = useState<T>(s.peek());
  useEffect(() => s.subscribe((x) => set(() => x)), [s]);
  return v;
}

/** Read the stored settings again (after storage was changed behind the signals' back: a test, or another tab). */
export function reloadNavPrefs(): void {
  navStep.value = sanitizeStep(Number(safeStorage.get(STEP_KEY) ?? DEFAULT_STEP));
  cubeSize.value = sanitizeCubeSize(Number(safeStorage.get(SIZE_KEY) ?? 100));
  rollArrows.value = loadGroups(false).includes('roll');
}
