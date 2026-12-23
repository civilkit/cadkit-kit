// Platform: one interface for file open/save, sample listing and where the
// wasm comes from. The web implementation is in ./web; desktop and mobile
// (Tauri, Capacitor) will add their own behind this interface.
export interface Platform {
  /** Pick one file and read it as bytes, plus text for the text kinds (see kinds.ts). `accept` limits the picker to those extensions (like ['.step', '.stp']); without it every file shows. */
  openFile(opts?: { accept?: string[] }): Promise<{ name: string; text: string; bytes?: Uint8Array } | null>;
  /** The same, for any number of files; empty when cancelled. */
  openFiles(opts?: { accept?: string[] }): Promise<Array<{ name: string; text: string; bytes?: Uint8Array }>>;
  /** Download a file. Text goes out as UTF-8; bytes as they are. `mime` defaults from the file extension. */
  saveFile(name: string, data: string | Uint8Array, mime?: string): Promise<void>;
  listSamples(): Promise<Array<{ id: string; title: string; url: string; detail?: string; category?: string; tags?: string[] }>>;
  wasmUrl(): string;
  /** True when a save can overwrite a file the user picked (File System Access API). */
  canOverwrite?(): boolean;
  /**
   * Save a document under `name`. With a `handle` from an earlier call the same file is overwritten without asking;
   * with `pick` (or no handle) the browser's save dialog is used where it exists, else the file is downloaded.
   * Resolves null when the user cancelled the dialog. `handle` in the result is opaque and null after a download.
   */
  saveDocument?(name: string, data: string, opts?: { handle?: unknown; pick?: boolean; /** the file behind `handle` changed elsewhere: told before the picker asks where to save */ onChanged?: (name: string) => void }): Promise<SavedDocument | null>;
  /** Read a file from a handle kept earlier. `denied` when the permission is not granted any more. */
  readHandle?(handle: unknown): Promise<{ name: string; text: string } | 'denied' | null>;
  /** Small persistent store for file handles (IndexedDB on the web). Null when unavailable. */
  handleStore?(): HandleStore | null;
  /** Detect installed desktop 3D-printing slicers (Tauri desktop only; empty in browser). */
  detectSlicers?(): Promise<SlicerInfo[]>;
  /** Open a `.3mf`/`.stl` plate in a detected slicer (desktop) or download it (browser fallback). */
  openInSlicer?(slicerId: string, bytes: Uint8Array, filename: string): Promise<SendToSlicerResult>;
}

import type { SlicerInfo, SendToSlicerResult } from './slicer';

export interface SavedDocument { name: string; handle: unknown | null }
export interface HandleStore {
  get(key: string): Promise<unknown | undefined>;
  set(key: string, handle: unknown): Promise<void>;
  delete(key: string): Promise<void>;
}

export { createWebPlatform } from './web';
export { saveDocumentWith, readHandleWith, idbHandleStore, type FsEnv } from './fsaccess';
export { FILE_KINDS, fileKindOf, isBinaryName, acceptFor, type FileKind } from './kinds';
export { gzipText, bytesText, fileText, isGzip, wantsGzip } from './gzip';
export { safeStorage } from './safeStorage';
export { detectDesktopSlicers, hasDesktopSlicerBridge, sendToSlicerWith, type SlicerInfo, type SendToSlicerResult } from './slicer';
