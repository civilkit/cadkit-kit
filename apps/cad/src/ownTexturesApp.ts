// The app's side of the user's own textures: the open part's pictures, the file picker, and telling the view what to load again.
import { forgetTexture } from '@kit/viewport';
import { controller, platform, store } from './appContext';
import { TEXTURE_ACCEPT, TEXTURES_KEY, changedTextures, ownTextureControls, setOwnTextureSource, shrinkImage, texturesOf } from './ownTextures';

const open = () => ({ textures: controller.docExtraValue(TEXTURES_KEY) });
setOwnTextureSource(() => texturesOf(open()));

const seen = new Map<string, string>();
/** Load again whatever pictures changed (a map added, an undo, another part opened). Call after a redraw. */
export function syncOwnTextures(): void { for (const id of changedTextures(seen)) forgetTexture(id); }

export const appOwnTextures = ownTextureControls({
  document: open,
  write: (list) => { controller.setUndoableExtra(TEXTURES_KEY, list.length ? list : null); controller.onExtraChange?.(TEXTURES_KEY); },
  pick: () => platform.openFile({ accept: TEXTURE_ACCEPT }),
  shrink: shrinkImage,
  notify: (text, level) => store.notify(text, level),
});
