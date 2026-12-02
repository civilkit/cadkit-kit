import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/preact';
import './i18n';
import { appBuild, appVersion } from './appVersion';
import { releasesSince, shouldShowWhatsNew, WhatsNewCallout } from './WhatsNewCallout';

beforeEach(() => { localStorage.clear(); document.body.innerHTML = '<div class="status"><a href="https://example.test/whats-new/">v0.8.18</a></div>'; });
afterEach(() => { cleanup(); appVersion.value = null; appBuild.value = null; });

describe('shouldShowWhatsNew', () => {
  it('only for a returning user on a different version', () => {
    expect(shouldShowWhatsNew('0.8.18', '0.8.17')).toBe(true);
    expect(shouldShowWhatsNew('0.8.18', '0.8.18')).toBe(false);
    expect(shouldShowWhatsNew('0.8.18', null)).toBe(false);   // first visit
    expect(shouldShowWhatsNew(null, '0.8.17')).toBe(false);
  });
});

describe('releasesSince', () => {
  const all = ['0.8.31', '0.8.30', '0.8.29', '0.8.28', '0.8.27', '0.8.19-preview', '0.9.0'];
  it('lists the released versions after the last seen up to the current one, oldest first', () => {
    expect(releasesSince(all, '0.8.27', '0.8.31')).toEqual(['0.8.28', '0.8.29', '0.8.30', '0.8.31']);
    expect(releasesSince(all, '0.8.30', '0.8.31')).toEqual(['0.8.31']);
    expect(releasesSince(all, '0.8.31', '0.8.31')).toEqual([]);
    expect(releasesSince(all, '0.8.9', '0.8.28')).toEqual(['0.8.27', '0.8.28']);   // numeric, not alphabetical
  });
  it('is empty without a list, a last seen version or a current one', () => {
    expect(releasesSince(null, '0.8.1', '0.8.2')).toEqual([]);
    expect(releasesSince({}, '0.8.1', '0.8.2')).toEqual([]);
    expect(releasesSince(all, null, '0.8.31')).toEqual([]);
  });
});

describe('WhatsNewCallout', () => {
  it('says how many releases came since the last visit, from the published list', async () => {
    const real = globalThis.fetch;
    globalThis.fetch = (async () => ({ ok: true, json: async () => ['0.8.18', '0.8.17', '0.8.16', '0.8.15'] })) as never;
    try {
      localStorage.setItem('cad.seenVersion', '0.8.15');
      appVersion.value = '0.8.18';
      const { container } = render(<WhatsNewCallout />);
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      expect(container.querySelector('[data-callout="whats-new"]')!.textContent).toContain('3 releases since your last visit (0.8.16 to 0.8.18)');
    } finally { globalThis.fetch = real; }
  });
  it('one release is said in the singular, and without the list the short text stays', async () => {
    const real = globalThis.fetch;
    globalThis.fetch = (async () => ({ ok: true, json: async () => ['0.8.18', '0.8.17'] })) as never;
    try {
      localStorage.setItem('cad.seenVersion', '0.8.17');
      appVersion.value = '0.8.18';
      const { container } = render(<WhatsNewCallout />);
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      expect(container.querySelector('[data-callout="whats-new"]')!.textContent).toContain('A new release since your last visit (0.8.18)');
    } finally { globalThis.fetch = real; }
    cleanup();
    globalThis.fetch = (async () => { throw new Error('offline'); }) as never;
    try {
      localStorage.setItem('cad.seenVersion', '0.8.17');
      const { container } = render(<WhatsNewCallout />);
      await act(async () => { appVersion.value = '0.8.18'; await new Promise((r) => setTimeout(r, 20)); });
      expect(container.querySelector('[data-callout="whats-new"]')!.textContent).toContain("We've added new functionality");
    } finally { globalThis.fetch = real; }
  });
  it('points at the version link after an update, and Done remembers the version', () => {
    localStorage.setItem('cad.seenVersion', '0.8.17');
    appVersion.value = '0.8.18';
    const { getByText, container } = render(<WhatsNewCallout />);
    expect(container.querySelector('[data-callout="whats-new"]')!.textContent).toContain("What's new in CadKit 0.8.18");
    fireEvent.click(getByText('Done'));
    expect(localStorage.getItem('cad.seenVersion')).toBe('0.8.18');
    expect(container.querySelector('.callout')).toBeNull();
  });
  it('says which build it is when version.json named it', () => {
    localStorage.setItem('cad.seenVersion', '0.8.17');
    appVersion.value = '0.8.18'; appBuild.value = { channel: 'preview', kit: '4d4e948f9849' };
    const { container } = render(<WhatsNewCallout />);
    expect(container.querySelector('[data-testid="whatsnew-build"]')!.textContent).toBe('Preview build, kit 4d4e948f');
  });
  it('a first visit shows nothing and records the version', () => {
    appVersion.value = '0.8.18';
    const { container } = render(<WhatsNewCallout />);
    expect(container.querySelector('.callout')).toBeNull();
    expect(localStorage.getItem('cad.seenVersion')).toBe('0.8.18');
  });
  it('appears when the version arrives after the first render (version.json loads late)', () => {
    localStorage.setItem('cad.seenVersion', '0.8.17');
    const { container } = render(<WhatsNewCallout />);
    expect(container.querySelector('.callout')).toBeNull();
    act(() => { appVersion.value = '0.8.18'; });
    expect(container.querySelector('[data-callout="whats-new"]')).not.toBeNull();
  });
});
