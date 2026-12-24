import { readFileSync } from 'node:fs';
// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/preact';
import { PrintPlateDialog } from './PrintPlateDialog';
import type { PlateBodyInput } from './printPlate';

function makeBox(w: number, d: number, h: number): Float32Array {
  const tris: number[] = [];
  const quad = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    e: [number, number, number],
  ) => {
    tris.push(...a, ...b, ...c, ...a, ...c, ...e);
  };
  quad([0, 0, 0], [0, d, 0], [w, d, 0], [w, 0, 0]);
  quad([0, 0, h], [w, 0, h], [w, d, h], [0, d, h]);
  quad([0, 0, 0], [w, 0, 0], [w, 0, h], [0, 0, h]);
  quad([0, d, 0], [0, d, h], [w, d, h], [w, d, 0]);
  quad([0, 0, 0], [0, 0, h], [0, d, h], [0, d, 0]);
  quad([w, 0, 0], [w, d, 0], [w, d, h], [w, 0, h]);
  return new Float32Array(tris);
}

const sampleBodies = (): PlateBodyInput[] => [
  { id: 'b1', name: 'Base', positions: makeBox(120, 90, 12), color: '#4c8bf5' },
  { id: 'b2', name: 'Lid', positions: makeBox(120, 90, 8), color: '#3fb950' },
];

afterEach(cleanup);

describe('PrintPlateDialog', () => {
  it('renders top-down SVG preview, placed bodies, and summary', () => {
    const { getByTestId } = render(
      <PrintPlateDialog
        bodies={sampleBodies()}
        partName="Box"
        detectSlicers={async () => []}
        onExportPlate={vi.fn()}
        onSendToSlicer={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(getByTestId('print-plate-svg')).toBeTruthy();
    // a finger drag only reaches the parts if the whole preview refuses the browser's pan (touch-action on an SVG child is ignored)
    expect(readFileSync('apps/cad/src/printPlate.css', 'utf8')).toMatch(/\.print-plate-svg \{[^}]*touch-action: none/);
    expect(getByTestId('plate-body-rect-b1')).toBeTruthy();
    expect(getByTestId('plate-body-rect-b2')).toBeTruthy();
    expect(getByTestId('print-plate-summary').textContent).toContain('2 of 2');
  });

  it('uses the panel kit (unit in the box, kit buttons) and the bed fields drive the plate: a typed width is a custom bed', () => {
    const { getByTestId, queryByTestId } = render(
      <PrintPlateDialog bodies={sampleBodies()} detectSlicers={async () => []} onExportPlate={vi.fn()} onSendToSlicer={vi.fn()} onClose={vi.fn()} />,
    );
    const dlg = getByTestId('print-plate-dialog');
    expect([...dlg.querySelectorAll('button')].filter((b) => !b.className).length).toBe(0);
    expect([...dlg.querySelectorAll('select')].filter((x) => !x.closest('.fedit-fld')).length).toBe(0);
    expect(dlg.querySelector('[data-path="bed-width"] .expr-unit, [data-path="bed-width"] .fedit-unit')?.textContent ?? dlg.querySelector('[data-path="bed-width"]')!.textContent).toContain('mm');
    // the main act in a browser is the download: Export Plate is the one primary button
    expect(getByTestId('print-plate-export').className).toContain('primary');
    expect(dlg.querySelectorAll('.btn.primary').length).toBe(1);
    const width = dlg.querySelector('[data-path="bed-width"] input') as HTMLInputElement;
    fireEvent.input(width, { target: { value: '80' } });   // 70 mm usable: neither 90 mm side fits
    expect((getByTestId('print-plate-preset') as HTMLSelectElement).value).toBe('custom');
    expect(getByTestId('print-plate-overflow').textContent).toContain('80 × 256 mm');
    // spacing 0 is allowed; turning off the 90° turn still packs both 120 x 90 bodies on the 256 bed
    fireEvent.input(width, { target: { value: '256' } });
    fireEvent.input(dlg.querySelector('[data-path="spacing"] input') as HTMLInputElement, { target: { value: '0' } });
    fireEvent.click(dlg.querySelector('[data-path="rotate90"] input') as HTMLInputElement);
    expect((dlg.querySelector('[data-path="rotate90"] input') as HTMLInputElement).checked).toBe(false);
    expect(queryByTestId('print-plate-overflow')).toBeNull();
    expect(getByTestId('print-plate-summary').textContent).toContain('2 of 2');
    // a typed width, then a printer picked: the box shows the printer's width once the field is left
    fireEvent.input(width, { target: { value: '300' } });
    fireEvent.blur(width);
    fireEvent.change(getByTestId('print-plate-preset'), { target: { value: 'prusa-mk4' } });
    expect((dlg.querySelector('[data-path="bed-width"] input') as HTMLInputElement).value).toBe('250');
    expect((dlg.querySelector('[data-path="bed-depth"] input') as HTMLInputElement).value).toBe('210');
  });

  it('highlights overflow when switching to a smaller bed preset', () => {
    const { getByTestId, queryByTestId } = render(
      <PrintPlateDialog
        bodies={sampleBodies()}
        detectSlicers={async () => []}
        onExportPlate={vi.fn()}
        onSendToSlicer={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(queryByTestId('print-plate-overflow')).toBeNull();
    // Switch to Bambu A1 Mini (180x180, usable 170x170): two 120x90 bodies cannot both fit
    fireEvent.change(getByTestId('print-plate-preset'), { target: { value: 'bambu-a1-mini' } });
    expect((document.querySelector('[data-path="bed-width"] input') as HTMLInputElement).value).toBe('180');
    expect(getByTestId('print-plate-overflow')).toBeTruthy();
    expect(getByTestId('print-plate-summary').textContent).toContain('1 of 2');
  });

  it('supports per-body include/exclude and lay-flat toggles', () => {
    const { getByTestId, queryByTestId } = render(
      <PrintPlateDialog
        bodies={[{ id: 'tall', name: 'Wall', positions: makeBox(10, 40, 80) }]}
        detectSlicers={async () => []}
        onExportPlate={vi.fn()}
        onSendToSlicer={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    // With lay-flat on (default), the 10x40x80 slab lies flat so height is 10 mm
    expect(getByTestId('plate-body-row-tall').textContent).toContain('× 10 mm');
    // Uncheck lay-flat -> height returns to 80 mm
    fireEvent.click(getByTestId('plate-layflat-tall'));
    expect(getByTestId('plate-body-row-tall').textContent).toContain('× 80 mm');
    // Uncheck include -> removed from plate and export/send disabled
    fireEvent.click(getByTestId('plate-include-tall'));
    expect(queryByTestId('plate-body-rect-tall')).toBeNull();
    expect((getByTestId('print-plate-export') as HTMLButtonElement).disabled).toBe(true);
    expect(queryByTestId('print-plate-send')).toBeNull();   // a browser has no desktop slicer to send to: Export Plate is the download
  });

  it('shows detected desktop slicers and sends to the chosen slicer', async () => {
    const onSend = vi.fn();
    const onExport = vi.fn();
    const { getByTestId } = render(
      <PrintPlateDialog
        bodies={sampleBodies()}
        detectSlicers={async () => [
          { id: 'bambu-studio', name: 'Bambu Studio' },
          { id: 'orcaslicer', name: 'OrcaSlicer' },
        ]}
        onExportPlate={onExport}
        onSendToSlicer={onSend}
        onClose={vi.fn()}
      />,
    );
    await waitFor(() => expect(getByTestId('print-plate-slicer-select')).toBeTruthy());
    fireEvent.change(getByTestId('print-plate-slicer-select'), { target: { value: 'orcaslicer' } });
    fireEvent.click(getByTestId('print-plate-send'));
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    expect(onSend.mock.calls[0][0]).toBe('orcaslicer');
    expect(onSend.mock.calls[0][1]).toBe('OrcaSlicer');
    expect(onSend.mock.calls[0][2].fittedCount).toBe(2);

    fireEvent.click(getByTestId('print-plate-export'));
    await waitFor(() => expect(onExport).toHaveBeenCalledTimes(1));
  });

  it('closes on Escape and Close button', () => {
    const onClose = vi.fn();
    const { getByTestId } = render(
      <PrintPlateDialog
        bodies={sampleBodies()}
        detectSlicers={async () => []}
        onExportPlate={vi.fn()}
        onSendToSlicer={vi.fn()}
        onClose={onClose}
      />,
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(getByTestId('print-plate-close'));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('tap a part to select it, Turn 90° swaps its footprint, Arrange again puts it back', () => {
    const { getByTestId, queryByTestId } = render(
      <PrintPlateDialog bodies={sampleBodies()} detectSlicers={async () => []} onExportPlate={vi.fn()} onSendToSlicer={vi.fn()} onClose={vi.fn()} />,
    );
    expect((getByTestId('print-plate-turn') as HTMLButtonElement).disabled).toBe(true);   // nothing selected
    const dims = () => getByTestId('plate-body-row-b1').textContent ?? '';
    expect(dims()).toContain('120 × 90 ×');
    fireEvent.pointerDown(getByTestId('plate-body-rect-b1'), { pointerId: 1 });
    expect(getByTestId('plate-body-row-b1').className).toContain('is-selected');
    expect(getByTestId('print-plate-tools').textContent).toContain('Base selected');
    fireEvent.click(getByTestId('print-plate-turn'));
    expect(dims()).toContain('90 × 120 ×');
    expect((getByTestId('print-plate-arrange') as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(getByTestId('print-plate-arrange'));
    expect(dims()).toContain('120 × 90 ×');
    expect(queryByTestId('print-plate-overlap')).toBeNull();
  });

  it('on a phone or tablet browser the share sheet is offered, with the plate file made ahead', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const nav = navigator as unknown as { share?: unknown; canShare?: unknown };
    const prev = { share: nav.share, canShare: nav.canShare };
    nav.share = share; nav.canShare = () => true;
    try {
      const onShared = vi.fn();
      const { getByTestId } = render(
        <PrintPlateDialog bodies={sampleBodies()} partName="Box" detectSlicers={async () => []} onExportPlate={vi.fn()} onSendToSlicer={vi.fn()} onShared={onShared} onClose={vi.fn()} />,
      );
      await waitFor(() => expect((getByTestId('print-plate-share') as HTMLButtonElement).disabled).toBe(false), { timeout: 3000 });
      fireEvent.click(getByTestId('print-plate-share'));
      expect(share).toHaveBeenCalledTimes(1);
      const arg = share.mock.calls[0][0] as { files: File[] };
      expect(arg.files[0].name).toBe('Box-plate.3mf');
      await waitFor(() => expect(onShared).toHaveBeenCalledWith('shared'));
    } finally { nav.share = prev.share; nav.canShare = prev.canShare; }
  });
});
