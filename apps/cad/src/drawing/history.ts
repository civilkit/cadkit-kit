// The open Drawing workspace's own undo history, for the app's Undo / Redo (the top bar, the palette): while the drawing is open they act on the sheet.
export interface DrawingHistory { undo(): void; redo(): void; canUndo(): boolean; canRedo(): boolean }
export const drawingHistory: { current: DrawingHistory | null } = { current: null };
