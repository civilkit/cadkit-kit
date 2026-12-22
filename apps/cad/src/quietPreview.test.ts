// A trial preview (a search for a thickness that builds) takes its turn with the panel's live preview: two at once would cancel one another.
import { describe, expect, it } from 'vitest';
import { quietPreview } from './quietPreview';

describe('a trial preview', () => {
  it('waits for the preview in flight, and the next one can wait for it', async () => {
    const order: string[] = [];
    let release = (): void => {};
    const live = new Promise<void>((r) => { release = r; }).then(() => { order.push('live done'); slot.previewInflight = null; });
    const slot = { previewInflight: live as Promise<void> | null, session: { preview: async () => { order.push('trial'); return { ok: false, errors: ['e'] }; } } };
    const done = quietPreview(slot, []);
    await Promise.resolve();
    expect(order).toEqual([]);
    release();
    await new Promise((r) => setTimeout(r, 0));
    expect(await done).toEqual({ ok: false, errors: ['e'] });
    expect(order).toEqual(['live done', 'trial']);
    expect(slot.previewInflight).toBeNull();
  });
  it('with no document says it does not build', async () => expect(await quietPreview({ previewInflight: null, session: null }, [])).toEqual({ ok: false }));
});
