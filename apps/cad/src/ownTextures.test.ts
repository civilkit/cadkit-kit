// The user's own pictures as surface textures: kept in the part file, offered in the Display popover and on a body.
import { describe, expect, it } from 'vitest';
import { sanitizeTexture } from '@kit/viewport';
import { MAX_TEXTURE_BYTES, changedTextures, mapsOfOwn, ownTextureControls, setOwnTextureSource, texturesOf, type OwnTexture, type OwnTextureHost } from './ownTextures';
import { previewTexture } from './render/previewTextures';

const bytes = new Uint8Array([1, 2, 3]);
const host = (file: { name: string; bytes?: Uint8Array } | null) => {
  let list: OwnTexture[] = [];
  const notes: string[] = [], writes: OwnTexture[][] = [];
  let next = file;
  const h: OwnTextureHost = {
    document: () => ({ textures: list }),
    write: (l) => { list = l; writes.push(l); },
    pick: async () => next,
    shrink: async (b, mime) => ({ bytes: b, mime }),
    notify: (text) => { notes.push(text); },
  };
  return { h, notes, writes, give: (f: typeof file) => { next = f; } };
};

describe('own textures', () => {
  it('keeps a picked picture in the part and returns a look that names it', async () => {
    const t = host({ name: 'Brushed steel.png', bytes });
    const own = ownTextureControls(t.h);
    const look = await own.add();
    expect(look).toMatchObject({ source: 'file', name: 'Brushed steel', scale: 400 });
    expect(sanitizeTexture(look)).toEqual(look);
    expect(own.list()).toHaveLength(1);
    expect(mapsOfOwn(own.list()[0]!)).toEqual({ map: 'data:image/png;base64,AQID' });
  });

  it('adds a normal and a roughness map to it', async () => {
    const t = host({ name: 'a.jpg', bytes });
    const own = ownTextureControls(t.h);
    const id = (await own.add())!.id;
    t.give({ name: 'a_n.png', bytes });
    await own.addMap(id, 'normal');
    await own.addMap(id, 'rough');
    expect(mapsOfOwn(own.list()[0]!)).toEqual({ map: 'data:image/jpeg;base64,AQID', normal: 'data:image/png;base64,AQID', rough: 'data:image/png;base64,AQID' });
    own.removeMap(id, 'normal');
    expect(mapsOfOwn(own.list()[0]!)).toEqual({ map: 'data:image/jpeg;base64,AQID', rough: 'data:image/png;base64,AQID' });
    own.remove(id);
    expect(own.list()).toEqual([]);
  });

  it('refuses what is not a picture or is too big, and says why; cancelling does nothing', async () => {
    for (const f of [{ name: 'a.step', bytes }, { name: 'a.png', bytes: new Uint8Array(MAX_TEXTURE_BYTES + 1) }, null]) {
      const t = host(f);
      expect(await ownTextureControls(t.h).add()).toBeNull();
      expect(t.writes).toEqual([]);
      expect(t.notes).toHaveLength(f ? 1 : 0);
    }
  });

  it('drops records of a hand-edited file that cannot be shown', () => {
    const good = { id: 'own_a', name: 'A', map: { mime: 'image/png', data: 'AA' } };
    expect(texturesOf({ textures: [good, { id: 'x' }, { ...good, id: 'bad id' }, { ...good, id: 'own_b', map: { mime: 'text/html', data: 'AA' } }, null] })).toEqual([good]);
  });

  it('names the textures whose pictures changed, so the view loads them again', () => {
    const a: OwnTexture = { id: 'own_a', name: 'A', map: { mime: 'image/png', data: 'AA' } };
    const seen = new Map<string, string>();
    expect(changedTextures(seen, [a])).toEqual(['own_a']);
    expect(changedTextures(seen, [a])).toEqual([]);
    expect(changedTextures(seen, [{ ...a, normal: a.map }])).toEqual(['own_a']);
  });
});

describe('own textures in the renderers', () => {
  it('come from the part, never from the online library', async () => {
    setOwnTextureSource(() => [{ id: 'own_r', name: 'R', map: { mime: 'image/png', data: 'AQID' } }]);
    const asked: string[] = [];
    const lib = { maps: async (id: string) => { asked.push(id); return null; } };
    const tx = await previewTexture({ source: 'file', id: 'own_r', scale: 200 }, lib);
    expect(tx).toMatchObject({ mime: 'image/png', scale: 200 });
    expect([...tx!.image]).toEqual([1, 2, 3]);
    expect(asked).toEqual([]);
    setOwnTextureSource(() => []);
    expect(await previewTexture({ source: 'file', id: 'own_r' }, lib)).toBeUndefined();
  });
});
