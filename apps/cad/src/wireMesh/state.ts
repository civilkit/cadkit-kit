// Whether the Wire mesh panel is open. On its own so that the command list can read it without loading the app.
import { signal } from '@preact/signals-core';

export const wireMeshOpen = signal(false);
