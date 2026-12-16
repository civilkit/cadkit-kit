// Small chrome components that re-render only themselves on a signal they read (not the whole App).
import type { ComponentChildren } from 'preact';
import { StartCard } from './StartHereCard';
import { useSignals } from './useSignals';
import { safeArea } from './safeInsets';
import { store } from './appContext';

/** The "Start here" card, re-rendered on its own when the free middle of the canvas moves (safeArea changes with every frame of a window drag; the app does not re-render for it). */
export function SafeStartCard(p: Omit<Parameters<typeof StartCard>[0], 'centerX'>) {
  useSignals(() => { safeArea.value; });
  return <StartCard {...p} centerX={safeArea.value.centerX} />;
}

/** Calls `children` with the hovered name and redraws only itself when that changes, so a pointer move does not redraw App. */
export function HoverScope({ children }: { children: (hover: string | null) => ComponentChildren }) {
  useSignals(() => { store.hover.value; });
  return <>{children(store.hover.value)}</>;
}
