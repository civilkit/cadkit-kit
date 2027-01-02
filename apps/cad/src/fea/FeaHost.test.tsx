// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/preact';
import { bumpViewportContent } from '../startContent';

const surfaceOf = vi.fn(async () => ({ faces: [], positions: [], triFace: [], failed: [], volume: 0 }));
vi.mock('./feaSurface', () => ({ surfaceOf }));
vi.mock('./FeaPanel', () => ({ FeaPanel: () => null }));
vi.mock('../materials', () => ({ allMaterials: () => [] }));
vi.mock('../appContext', () => ({
  app: {},
  controller: { bodyFaces: () => null, bodyBox: () => ({}), rollbackCount: () => null },
  feaStore: { state: { value: { open: true } }, sync() {}, endPicking() {} },
  hlNames: () => [],
  store: { selection: { value: [] }, mode: { value: 'face' } },
}));
afterEach(cleanup);

it('reads the body again when the one on screen changes, which can be after the document did (rollback)', async () => {
  const { FeaHost } = await import('./FeaHost');
  const el = () => <FeaHost doc={null} partKey="p" left={0} />;
  const r = render(el());
  await vi.waitFor(() => expect(surfaceOf).toHaveBeenCalledTimes(1));
  r.rerender(el());
  bumpViewportContent();   // the rebuilt body is shown
  r.rerender(el());
  await vi.waitFor(() => expect(surfaceOf).toHaveBeenCalledTimes(2));
});
