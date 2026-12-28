// The pictures are a viewer-side field of the part: kept in the file, undone like any change, and never sent to the kernel.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory } from './controller';
import './i18n';
import { TEXTURES_KEY } from './ownTextures';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
const tex = (id: string) => ({ id, name: id, map: { mime: 'image/png', data: 'AQID' } });

describe('own textures in the document', { skip: !process.env.CK_WASM }, () => {
  it('are saved with the part, undone and redone, and kept away from the kernel', async () => {
    const sent: unknown[] = [];
    const kernel: KernelFactory = { async open(d) { sent.push(d); const s = await Session.open(d); sessions.push(s); return s; } };
    const c = new Controller({ store: createStore(), view: { setBody() {}, setHighlight() {}, setSketchEdit() {} }, kernel });
    await c.load({ format: 'ck-part', version: 1, name: 'P', features: [], textures: [tex('own_a')] } as never);
    expect(sent[0]).not.toHaveProperty('textures');
    expect((c.document() as unknown as { textures: unknown }).textures).toEqual([tex('own_a')]);
    c.setUndoableExtra(TEXTURES_KEY, [tex('own_a'), tex('own_b')]);
    expect(c.docExtraValue(TEXTURES_KEY)).toHaveLength(2);
    await c.undo();
    expect(c.docExtraValue(TEXTURES_KEY)).toHaveLength(1);
    await c.redo();
    expect(c.docExtraValue(TEXTURES_KEY)).toHaveLength(2);
  }, 120000);
});
