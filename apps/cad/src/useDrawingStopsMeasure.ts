import { useEffect } from 'preact/hooks';

/** Measure picks on the 3D part, which the drawing sheet covers: opening the Drawing tab switches it off. */
export function useDrawingStopsMeasure(drawingOpen: boolean, measuring: boolean, toggleMeasure: (on?: boolean) => void): void {
  useEffect(() => { if (drawingOpen && measuring) toggleMeasure(false); }, [drawingOpen]);
}
