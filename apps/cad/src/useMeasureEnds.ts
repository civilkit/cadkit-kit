import { useEffect, useRef } from 'preact/hooks';

export interface MeasureContext { drawingOpen: boolean; /** the panel holding the Measure card is on screen */ panelShown: boolean; editingId: string | null; sketching: boolean; documentId: string }

/** Measure is a way of reading the part, and while it is on the view's editing aids are away, so moving on to anything else
 *  ends it: Escape, the Drawing tab (the sheet covers the part), closing its panel, a feature or sketch, another document. */
export function useMeasureEnds(measuring: boolean, toggleMeasure: (on?: boolean) => void, now: MeasureContext): void {
  const before = useRef(now);
  useEffect(() => {
    const was = before.current;
    before.current = now;
    if (!measuring) return;
    if ((now.drawingOpen && !was.drawingOpen) || (!now.panelShown && was.panelShown) || (now.editingId && now.editingId !== was.editingId)
      || (now.sketching && !was.sketching) || now.documentId !== was.documentId) toggleMeasure(false);
  }, [now.drawingOpen, now.panelShown, now.editingId, now.sketching, now.documentId]);
  useEffect(() => {
    if (!measuring) return;
    const key = (e: KeyboardEvent): void => {
      const el = e.target instanceof Element ? e.target : null;
      // Escape belongs first to a field being typed in or to whatever dialog or menu is over the view (other handlers mark it handled, so that says nothing)
      if (e.key !== 'Escape' || el?.closest('input, textarea, select') || document.querySelector('dialog[open], [role="dialog"], [role="menu"], [role="listbox"]:not(.body-list)')) return;
      toggleMeasure(false);
    };
    addEventListener('keydown', key, true);   // capture: other handlers stop Escape before it bubbles here
    return () => removeEventListener('keydown', key, true);
  }, [measuring, toggleMeasure]);
}
