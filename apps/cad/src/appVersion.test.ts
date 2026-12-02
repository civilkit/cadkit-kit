import { beforeEach, describe, expect, it } from 'vitest';
import { appBuild, appVersion, buildText, loadAppVersion, versionLink } from './appVersion';

const ok = (body: unknown) => (async () => ({ ok: true, json: async () => body })) as unknown as typeof fetch;

describe('appVersion', () => {
  beforeEach(() => { appVersion.value = null; });
  it('reads the version from version.json', async () => {
    await loadAppVersion(ok({ version: '0.7.3', kit: 'abc', kernel: 'x' }), 'https://example.test/cad/');
    expect(appVersion.value).toBe('0.7.3');
  });
  it('stays unknown for a missing file, an odd body or a failed fetch', async () => {
    await loadAppVersion((async () => ({ ok: false })) as unknown as typeof fetch, 'https://example.test/cad/');
    await loadAppVersion(ok({ version: 7 }), 'https://example.test/cad/');
    await loadAppVersion(ok(null), 'https://example.test/cad/');
    await loadAppVersion((async () => { throw new Error('offline'); }) as unknown as typeof fetch, 'https://example.test/cad/');
    expect(appVersion.value).toBeNull();
  });
  it('links to the What\'s new page next to the app', () => {
    expect(versionLink('0.7.3', 'https://example.test/cad/')).toEqual([{ label: 'v0.7.3', href: 'https://example.test/cad/whats-new/' }]);
    expect(versionLink(null, 'https://example.test/cad/')).toEqual([]);
  });
  it('keeps the channel and the kit commit, and says them in a tooltip', async () => {
    appBuild.value = null;
    await loadAppVersion(ok({ version: '0.8.31', kit: '4d4e948f9849-dirty', kernel: 'x', channel: 'preview' }), 'https://example.test/cad/');
    expect(appBuild.value).toEqual({ channel: 'preview', kit: '4d4e948f9849-dirty' });
    expect(buildText(appBuild.value)).toBe('Preview build, kit 4d4e948f');
    expect(buildText({ channel: 'release', kit: 'abcdef012345' })).toBe('Release build, kit abcdef01');
    expect(buildText(null)).toBe('');
    expect(buildText({ channel: '', kit: '' })).toBe('');
    expect(versionLink('0.8.31', 'https://example.test/cad/', 'Preview build')[0]).toEqual({ label: 'v0.8.31', href: 'https://example.test/cad/whats-new/', title: 'Preview build' });
  });
});
