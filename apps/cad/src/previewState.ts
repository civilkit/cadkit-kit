// Whether an editor preview is in flight (the kernel is still answering): the editor shows a "checking" state instead of the last answer.
import { signal } from '@preact/signals-core';
export const previewChecking = signal(false);
/** The last preview of the open editor was refused by the kernel (the shown answers, like a cell count, are from an older draft). Cleared by the next good preview or when the preview is dropped. */
export const previewRefused = signal(false);
/** The plain sentence for the refusal of the last preview (empty when there is none): the panel shows it instead of a generic line. */
export const previewRefusal = signal('');
