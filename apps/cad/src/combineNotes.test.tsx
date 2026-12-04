import { afterEach, describe, expect, it } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/preact';
import type { PartDoc } from '@ck/part-model';
import { FeatureEditor } from '@kit/ui';
import { optionsFor } from './FeatureOptions';
import './i18n';

afterEach(cleanup);
type Wire = Record<string, unknown>;
const doc = (...f: Wire[]): PartDoc => ({ format: 'ck-part', version: 1, name: 't', features: f, seq: 9 }) as unknown as PartDoc;

function mount(feature: Wire) {
  const r = render(<FeatureEditor feature={feature} onDraft={() => {}} onConfirm={() => {}} onCancel={() => {}} options={(a) => optionsFor(a, doc(feature))} />);
  const q = (sel: string) => r.container.querySelector(sel) as HTMLElement | null;
  return { ...r, q };
}
const combine = (extra: Wire): Wire => ({ type: 'combine', id: 'K1', op: 'union', target: { body: 'A' }, tools: [{ body: 'B' }], ...extra });

describe('Combine editor notes', () => {
  it('a tip says in words what the chosen operation does to the bodies, and whether the tools stay', () => {
    expect(mount(combine({})).q('[data-testid="info-combine-op"]')).not.toBeNull();
    const tip = (f: Wire) => { const m = mount(f); fireEvent.click(m.q('[data-testid="info-combine-op"]') as HTMLElement); return m.container.textContent ?? ''; };
    expect(tip(combine({ op: 'cut' }))).toContain('taken out of the target');
    cleanup();
    expect(tip(combine({ op: 'intersect', keepTools: true }))).toContain('the tool bodies stay as they are');
    cleanup();
    expect(tip(combine({ op: 'split' }))).toContain('two bodies');
  });
  it('no tool bodies is said before the build says it', () => {
    expect(mount(combine({ tools: [] })).q('[data-testid="combine-no-tools"]')).not.toBeNull();
    cleanup();
    expect(mount(combine({})).q('[data-testid="combine-no-tools"]')).toBeNull();
  });
});
