import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import type { Command } from '@kit/ui';
import './i18n';
import { ExportMenu } from './ExportMenu';

afterEach(cleanup);

const items = (run = vi.fn()): Command[] => [
  { id: 'export-stl', label: 'STL (binary)', tab: 'Home', group: 'Export', run },
  { id: 'export-dxf-sketch', label: 'DXF of the sketch', tab: 'Home', group: 'Export', enabled: () => false, why: () => 'Open a sketch first', run },
];
/** the menu opened with its mesh options section unfolded */
const unfold = () => { localStorage.clear(); const h = screen.getByText('Mesh options').closest('[role=button]') as HTMLElement; if (h.getAttribute('aria-expanded') !== 'true') fireEvent.click(h); };
function Host(p: { items: Command[] }) {
  const [open, setOpen] = useState(false);
  return <div><ExportMenu items={p.items} open={open} onOpenChange={setOpen} keys="Ctrl+E" /><p>elsewhere</p></div>;
}

describe('ExportMenu', () => {
  it('is closed until the button is pressed, then lists the formats', () => {
    render(<Host items={items()} />);
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(screen.getByLabelText('Export'));
    expect(screen.getAllByRole('menuitem').map((b) => b.textContent)).toEqual(['STL, binary (.stl)', 'Sketch as DXF (.dxf)']);
  });
  it('runs the chosen command and closes; a disabled format does nothing', () => {
    const run = vi.fn();
    render(<Host items={items(run)} />);
    fireEvent.click(screen.getByLabelText('Export'));
    const dxf = screen.getByText('Sketch as DXF (.dxf)').closest('button') as HTMLButtonElement;
    expect(dxf.disabled).toBe(true);
    expect(dxf.title).toBe('Open a sketch first');
    fireEvent.click(screen.getByText('STL, binary (.stl)'));
    expect(run).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });
  it('closes on Escape and on a click outside', () => {
    render(<Host items={items()} />);
    fireEvent.click(screen.getByLabelText('Export'));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(screen.getByLabelText('Export'));
    fireEvent.mouseDown(screen.getByText('elsewhere'));
    expect(screen.queryByRole('menu')).toBeNull();
  });
  it('shows an Only visible bodies checkbox when asked and reports its changes', () => {
    const onChange = vi.fn();
    render(<ExportMenu items={items()} open onOpenChange={() => {}} visibleOnly={{ on: false, onChange }} />);
    unfold();
    fireEvent.click(screen.getByLabelText('Visible bodies only'));
    expect(onChange).toHaveBeenCalledWith(true);
  });
  it('shows the mesh quality and chord rows when asked and reports their changes', () => {
    const onQuality = vi.fn(), onChord = vi.fn();
    render(<ExportMenu items={items()} open onOpenChange={() => {}} meshQuality={{ quality: 'normal', chord: '', onQuality, onChord }} />);
    // folded, the section says what is set
    expect(screen.getByText('Mesh options').closest('.fedit-sec')!.textContent).toContain('Normal');
    unfold();
    const seg = screen.getByRole('radiogroup', { name: 'Quality' });
    expect(Array.from(seg.querySelectorAll('[role=radio]')).map((o) => o.getAttribute('data-value'))).toEqual(['coarse', 'normal', 'fine']);
    expect(seg.querySelector('[aria-checked=true]')!.getAttribute('data-value')).toBe('normal');
    fireEvent.click(screen.getByRole('radio', { name: 'Coarse' }));
    expect(onQuality).toHaveBeenCalledWith('coarse');
    fireEvent.input(screen.getByLabelText('Chord tolerance'), { target: { value: '0.1' } });
    expect(onChord).toHaveBeenCalledWith('0.1');
  });
  it('has no quality or reference mesh rows unless asked', () => {
    render(<ExportMenu items={items()} open onOpenChange={() => {}} />);
    expect(screen.queryByText('Mesh options')).toBeNull();
  });
  it('shows the reference meshes choice, Not included first, and reports a change', () => {
    const onChange = vi.fn();
    render(<ExportMenu items={items()} open onOpenChange={() => {}} refMeshes={{ value: 'none', onChange }} />);
    unfold();
    const sel = screen.getByLabelText('Reference meshes') as HTMLSelectElement;
    expect(Array.from(sel.options).map((o) => o.textContent)).toEqual(['Not included', 'Included']);
    expect(sel.value).toBe('none');
    fireEvent.change(sel, { target: { value: 'included' } });
    expect(onChange).toHaveBeenCalledWith('included');
  });
  it('groups the formats by kind of file, CAD first, in the order of EXPORT_GROUPS', () => {
    const mk = (id: string): Command => ({ id, label: id, tab: 'Home', group: 'Export', run: vi.fn() });
    render(<ExportMenu items={['export-script', 'export-stl', 'print-plate', 'export-step', 'export-dxf-views'].map(mk)} open onOpenChange={() => {}} />);
    expect(screen.getAllByRole('group').map((g) => g.getAttribute('aria-label'))).toEqual(['CAD', 'Mesh', '3D printing', '2D', 'Other']);
    expect(screen.getAllByRole('menuitem').map((b) => b.textContent)).toEqual(['STEP (.step)', 'STL, binary (.stl)', 'Print plate / send to slicer…', '3 views as DXF (.dxf)', 'History as script (.js)']);
  });
});
