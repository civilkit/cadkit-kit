// Several documents picked or dropped together: opened one after another, each in a tab of its own.
import { dropKind } from './names';

export interface PickedDoc { name: string; text(): Promise<string>; bytes(): Promise<Uint8Array> }
export interface OpenManyDeps {
  /** True when no tab is left for another document; it also says so. */
  noRoom(): boolean;
  openPart(text: () => Promise<string>, name: string): Promise<void>;
  /** A STEP file comes in as a part, without the kind dialog. */
  importStep(text: string, name: string): Promise<void>;
  importSolidcraft(bytes: Uint8Array, name: string): Promise<void>;
}

export async function openMany(list: readonly PickedDoc[], d: OpenManyDeps): Promise<void> {
  for (const f of list) {
    if (d.noRoom()) return;
    const kind = dropKind(f.name);
    if (kind === 'step') await d.importStep(await f.text(), f.name);
    else if (kind === 'solidcraft') await d.importSolidcraft(await f.bytes(), f.name);
    else await d.openPart(() => f.text(), f.name);
  }
}
