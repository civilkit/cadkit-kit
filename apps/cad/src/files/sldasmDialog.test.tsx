import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { SldasmDialog, type SldasmDialogProps } from './SldasmDialog';
import { planDrop } from './drop';
import { partFileFor } from './sldasmImport';
import { OPEN_ACCEPT, IMPORT_ACCEPT, dropKind } from './names';

const info = { ok: true as const, info: { name: 'Machine', parts: ['Plate.SLDPRT', 'Bracket.SLDPRT'], count: 3, hidden: 1, notes: [] } };
const f = (name: string) => ({ name, bytes: async () => new Uint8Array([1]) });
function mount(more: Partial<SldasmDialogProps> = {}) {
  const props: SldasmDialogProps = { name: 'machine.sldasm', files: [f('plate.sldprt')], read: async () => info, pick: async () => [f('Bracket.SLDPRT')],
    run: vi.fn(async () => null), onClose: vi.fn(), ...more };
  render(<SldasmDialog {...props} />);
  return props;
}
const row = (name: string) => document.querySelector(`[data-part="${name}"]`)?.getAttribute('data-state');

describe('the assembly import dialog', () => {
  afterEach(cleanup);
  it('lists the part files, which are there and which are missing, and takes more', async () => {
    const p = mount();
    await waitFor(() => expect(row('Plate.SLDPRT')).toBe('ready'));
    expect(row('Bracket.SLDPRT')).toBe('missing');
    expect(document.body.textContent).toContain('3 components, 1 hidden');
    fireEvent.click(screen.getByText('Add part files…'));
    await waitFor(() => expect(row('Bracket.SLDPRT')).toBe('ready'));
    fireEvent.click(screen.getByText('Import'));
    await waitFor(() => expect(p.run).toHaveBeenCalled());
    const [files, joints] = (p.run as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(files.map((x: { name: string }) => x.name)).toEqual(['plate.sldprt', 'Bracket.SLDPRT']);
    expect(joints).toBe(false);
    await waitFor(() => expect(p.onClose).toHaveBeenCalled());
  });
  it('asks for joints only when ticked, and stays open with the reason when the import fails', async () => {
    const run = vi.fn(async (_files: unknown, _joints: boolean) => 'the assembly could not be built' as string | null);
    const p = mount({ run });
    await waitFor(() => expect(row('Plate.SLDPRT')).toBe('ready'));
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByText('Import'));
    await waitFor(() => expect(document.body.textContent).toContain('the assembly could not be built'));
    expect(run.mock.calls[0]![1]).toBe(true);
    expect(p.onClose).not.toHaveBeenCalled();
  });
  it('a file that cannot be read says why and cannot be imported; Escape closes', async () => {
    const p = mount({ read: async () => ({ ok: false as const, message: 'not an assembly' }) });
    await waitFor(() => expect(document.body.textContent).toContain('not an assembly'));
    expect((screen.getByText('Import') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(p.onClose).toHaveBeenCalled();
  });
});

describe('opening an assembly', () => {
  it('is offered in the file pickers', () => {
    expect(dropKind('machine.SLDASM')).toBe('sldasm');
    expect(OPEN_ACCEPT).toContain('.sldasm');
    expect(IMPORT_ACCEPT).toContain('.sldasm');
  });
  it('takes the part files picked or dropped with it', () => {
    expect(planDrop(['a.sldprt', 'top.sldasm', 'sub.SLDASM', 'b.SLDPRT'])).toMatchObject({ action: 'open', kind: 'sldasm', name: 'top.sldasm', bins: ['a.sldprt', 'b.SLDPRT'] });
    expect(planDrop(['top.sldasm'])).toMatchObject({ action: 'open', kind: 'sldasm', name: 'top.sldasm' });
    expect(planDrop(['top.sldasm', 'photo.png'])).toEqual({ action: 'multiple' });
  });
});

describe('finding a part file for a reference', () => {
  const files = [f('20260105_Plate.SLDPRT'), f('Bracket.sldprt'), f('old_Bracket.sldprt'), f('a_Pin.sldprt'), f('b_Pin.sldprt'), f('Bigplate.sldprt')];
  const found = (want: string) => partFileFor(want, files)?.name;
  it('takes the exact name, whatever its letter case, before a prefixed copy', () => expect(found('BRACKET.SLDPRT')).toBe('Bracket.sldprt'));
  it('takes a single copy that only adds a prefix (a date or project put in front by a download)', () => expect(found('Plate.SLDPRT')).toBe('20260105_Plate.SLDPRT'));
  it('does not guess between two, nor match a longer word', () => {
    expect(found('Pin.sldprt')).toBeUndefined();
    expect(found('plate.sldprt')).toBe('20260105_Plate.SLDPRT');
    expect(found('late.sldprt')).toBeUndefined();
  });
});
