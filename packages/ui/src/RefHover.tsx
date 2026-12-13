import { createContext } from 'preact';

/** How a card's reference lists tell the app which reference the pointer, the keyboard focus or a tap is on (see `FeatureEditor`'s `onRefHover`
 *  and `refBroken`). The app's per-feature option forms read it, so every card's reference list lights its item in the 3D view the same way. */
export interface RefHoverApi {
  hover?(path: string, item: unknown | null): void;
  broken?(path: string, item: unknown): boolean;
}
export const RefHoverContext = createContext<RefHoverApi | null>(null);
