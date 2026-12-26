import { render, fireEvent, cleanup } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RefTieDialog } from './RefTieDialog';
import { tieOffer } from './refTieOffer';

const offer = () => ({
  ops: [{ op: 'replace' as const, id: 'F1', feature: { type: 'sketch', id: 'F1' } }],
  ties: [{ feature: 'F3', ref: 'F2.S.h1', options: [{ id: 'F2.S.h2' }, { id: 'F2.S.h3' }] }],
  candidate: { features: [{ type: 'sketch', id: 'F1' }, { type: 'shell', id: 'F3', faces: ['F2.S.h1'], name: 'Hollow' }] },
});

function mount() {
  const preview = vi.fn(async (_ops: unknown[]) => ({ ok: true })), cancelPreview = vi.fn(async () => {}), edit = vi.fn(async (_ops: unknown[]) => ({ ok: true }));
  const r = render(<RefTieDialog controller={{ preview, cancelPreview, edit } as never} />);
  return { ...r, preview, cancelPreview, edit };
}
const faces = (ops: unknown[]) => (ops[1] as { feature: { faces: string[] } }).feature.faces;

afterEach(() => { cleanup(); tieOffer.value = null; });

describe('RefTieDialog', () => {
  it('is closed until there is something to choose', () => {
    expect(mount().queryByTestId('ref-tie-dialog')).toBeNull();
  });

  it('does not cover or dim the view it is previewing in', () => {
    tieOffer.value = offer();
    const m = mount();
    expect(m.container.querySelector('.dlg-back')).toBeNull();
  });

  it('names the feature, previews the chosen match and applies it with the redraw', async () => {
    tieOffer.value = offer();
    const m = mount();
    expect(m.getByTestId('ref-tie-dialog').textContent).toContain('Hollow');
    await vi.waitFor(() => expect(faces(m.preview.mock.lastCall![0])).toEqual(['F2.S.h2']));
    fireEvent.click(m.getByTestId('ref-tie-0-1'));
    await vi.waitFor(() => expect(faces(m.preview.mock.lastCall![0])).toEqual(['F2.S.h3']));
    fireEvent.click(m.getByTestId('ref-tie-ok'));
    await vi.waitFor(() => expect(m.edit).toHaveBeenCalled());
    expect(faces(m.edit.mock.lastCall![0])).toEqual(['F2.S.h3']);
    expect(m.queryByTestId('ref-tie-dialog')).toBeNull();
  });

  it('cancel drops the preview and changes nothing', async () => {
    tieOffer.value = offer();
    const m = mount();
    fireEvent.click(m.getByTestId('ref-tie-cancel'));
    expect(m.cancelPreview).toHaveBeenCalled();
    expect(m.edit).not.toHaveBeenCalled();
    expect(m.queryByTestId('ref-tie-dialog')).toBeNull();
  });
});
