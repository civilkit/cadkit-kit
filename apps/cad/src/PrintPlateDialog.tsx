// Print Plate & Send to Slicer dialog: printer bed presets, 2D top-down bed preview with overflow
// highlight, per-body include/exclude + lay-flat toggles, Export Plate (.3mf) and Direct Send to Slicer.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { CheckField, EditorSection, Icon, Note, NumField, Warn } from '@kit/ui';
import type { SlicerInfo } from '@kit/platform';
import { t } from './i18n';
import './files/files.css';
import './printPlate.css';
import {
  PRINTER_BED_PRESETS,
  applyPlateEdits,
  canShareFile,
  exportPrintPlate3mf,
  findBedPreset,
  packPlate,
  type PlateBodyInput,
  type PlateEdit,
  type PlateLayoutResult,
} from './printPlate';

export interface PrintPlateDialogProps {
  bodies: readonly PlateBodyInput[];
  partName?: string;
  /** Detect installed desktop slicers (empty in browser). */
  detectSlicers(): Promise<SlicerInfo[]>;
  onExportPlate(layout: PlateLayoutResult): Promise<void> | void;
  onSendToSlicer(slicerId: string, slicerName: string, layout: PlateLayoutResult): Promise<void> | void;
  /** Called with the system share sheet's outcome (a phone or tablet browser hands the plate to a slicer app through it). */
  onShared?(outcome: 'shared' | 'cancelled' | 'failed', message?: string): void;
  onClose(): void;
}

const DEFAULT_BODY_FILLS = ['#4c8bf5', '#3fb950', '#d29922', '#a371f7', '#f778ba', '#39c5cf'];

/** A field's value as a number: NumField hands back a number, or text it could not read (kept as the fallback). */
function positive(v: number | string, fallback: number, zeroOk = false): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) && (zeroOk ? n >= 0 : n > 0) ? n : fallback;
}

export function PrintPlateDialog(p: PrintPlateDialogProps) {
  const [presetId, setPresetId] = useState<string>('bambu-x1c');
  const [bedWidth, setBedWidth] = useState<number>(256);
  const [bedDepth, setBedDepth] = useState<number>(256);
  const [spacing, setSpacing] = useState<number>(4);
  const [allowRotate90, setAllowRotate90] = useState<boolean>(true);
  const [included, setIncluded] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(p.bodies.map((b) => [b.id, b.included !== false])),
  );
  const [layFlat, setLayFlat] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(p.bodies.map((b) => [b.id, b.layFlat !== false])),
  );
  const [slicers, setSlicers] = useState<SlicerInfo[]>([]);
  const [selectedSlicer, setSelectedSlicer] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);
  const [sel, setSel] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, PlateEdit>>({});
  const [shareFile, setShareFile] = useState<File | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [svgPx, setSvgPx] = useState(0);
  const drag = useRef<{ id: string; mx: number; my: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        p.onClose();
      }
    };
    addEventListener('keydown', onKey, true);
    return () => removeEventListener('keydown', onKey, true);
  }, [p.onClose]);

  useEffect(() => {
    let alive = true;
    p.detectSlicers()
      .then((list) => {
        if (!alive) return;
        setSlicers(list);
        if (list.length > 0) setSelectedSlicer(list[0].id);
      })
      .catch(() => {
        if (alive) setSlicers([]);
      });
    return () => { alive = false; };
  }, [p.detectSlicers]);

  const pad = 12;
  const widthMm = positive(bedWidth, 256);
  const depthMm = positive(bedDepth, 256);
  const spacingMm = positive(spacing, 4, true);

  const configuredBodies = useMemo<PlateBodyInput[]>(
    () =>
      p.bodies.map((b) => ({
        ...b,
        included: included[b.id] ?? true,
        layFlat: layFlat[b.id] ?? true,
      })),
    [p.bodies, included, layFlat],
  );

  const packed = useMemo(
    () =>
      packPlate(configuredBodies, {
        bedWidthMm: widthMm,
        bedDepthMm: depthMm,
        spacingMm,
        allowRotate90,
      }),
    [configuredBodies, widthMm, depthMm, spacingMm, allowRotate90],
  );
  // the user's hand edits (a part moved or turned) go on top of the packed layout; a part that is no longer included loses its edit
  const layout = useMemo(() => applyPlateEdits(packed, edits), [packed, edits]);
  const overlapping = layout.overlapping;
  // the plate as a file, made ahead: the iOS share sheet only opens from the tap itself, so the file cannot be built after it
  useEffect(() => {
    setShareFile(null);   // the old file is the old arrangement: Share waits for the new one
    if (!canShareFile(null)) return;
    let alive = true;
    const h = setTimeout(() => {
      void exportPrintPlate3mf(layout, p.partName).then((r) => {
        if (!alive) return;
        setShareFile(r.file ? new File([r.file.data as BlobPart], r.file.name, { type: r.file.mime }) : null);
      });
    }, 250);
    return () => { alive = false; clearTimeout(h); };
  }, [layout]);
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const measure = () => setSvgPx(el.getBoundingClientRect().width);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const placedById = useMemo(() => new Map(layout.placed.map((b) => [b.id, b])), [layout.placed]);
  const overflowById = useMemo(() => new Map(layout.overflow.map((b) => [b.id, b])), [layout.overflow]);

  /** A pointer in the preview in bed millimetres (the preview's y points up). */
  const mmAt = (ev: PointerEvent): { x: number; y: number } | null => {
    const el = svgRef.current;
    const ctm = typeof el?.getScreenCTM === 'function' ? el.getScreenCTM() : null;
    if (!el || !ctm) return null;
    const pt = el.createSVGPoint();
    pt.x = ev.clientX; pt.y = ev.clientY;
    const q = pt.matrixTransform(ctm.inverse());
    return { x: q.x - pad, y: depthMm - (q.y - pad) };
  };
  const onPartDown = (ev: PointerEvent, id: string) => {
    setSel(id);
    const at = mmAt(ev);
    const b = layout.placed.find((x) => x.id === id);
    if (!at || !b) return;
    drag.current = { id, mx: at.x, my: at.y, x: b.x, y: b.y };
    (ev.currentTarget as Element).setPointerCapture?.(ev.pointerId);
    ev.preventDefault();
  };
  const onPartMove = (ev: PointerEvent) => {
    const d = drag.current;
    const at = d ? mmAt(ev) : null;
    if (!d || !at) return;
    const x = Math.round(d.x + (at.x - d.mx)), y = Math.round(d.y + (at.y - d.my));
    setEdits((prev) => ({ ...prev, [d.id]: { ...prev[d.id], x, y } }));
  };
  const onPartUp = () => { drag.current = null; };
  const turnSel = () => {
    const b = sel ? layout.placed.find((x) => x.id === sel) : null;
    if (!sel || !b) return;
    const cx = b.x + b.width / 2, cy = b.y + b.depth / 2;
    setEdits((prev) => ({ ...prev, [sel]: { turns: (prev[sel]?.turns ?? 0) + 1, x: Math.round(cx - b.depth / 2), y: Math.round(cy - b.width / 2) } }));
  };
  const arrangeAgain = () => { setEdits({}); };
  const handleShare = () => {
    const f = shareFile;
    if (!f || busy) return;
    const nav = navigator as Navigator & { share(d: ShareData): Promise<void> };
    nav.share({ files: [f], title: f.name }).then(
      () => p.onShared?.('shared'),
      (e: unknown) => p.onShared?.((e as { name?: string })?.name === 'AbortError' ? 'cancelled' : 'failed', String((e as Error)?.message ?? e)),
    );
  };

  const onPresetChange = (id: string) => {
    setPresetId(id);
    const preset = findBedPreset(id);
    if (preset && id !== 'custom') {
      setBedWidth(preset.widthMm);
      setBedDepth(preset.depthMm);
    }
  };

  const onWidthInput = (val: number | string) => {
    setBedWidth(positive(val, widthMm));
    setPresetId('custom');
  };

  const onDepthInput = (val: number | string) => {
    setBedDepth(positive(val, depthMm));
    setPresetId('custom');
  };

  const handleExport = async () => {
    if (busy || layout.fittedCount === 0) return;
    setBusy(true);
    try {
      await p.onExportPlate(layout);
    } finally {
      setBusy(false);
    }
  };

  const handleSend = async () => {
    if (busy || layout.fittedCount === 0) return;
    setBusy(true);
    try {
      const slicer = slicers.find((s) => s.id === selectedSlicer);
      await p.onSendToSlicer(slicer?.id ?? '', slicer?.name ?? '', layout);
    } finally {
      setBusy(false);
    }
  };

  /** A slicer to send to, or a share sheet: that is the main act, and Export Plate the second one. */
  const sendable = slicers.length > 0 || canShareFile(null);
  const vbW = widthMm + pad * 2;
  const vbH = depthMm + pad * 2;
  const gridStep = widthMm >= 280 || depthMm >= 280 ? 50 : 25;
  const gridXs: number[] = [];
  for (let gx = gridStep; gx < widthMm; gx += gridStep) gridXs.push(gx);
  const gridYs: number[] = [];
  for (let gy = gridStep; gy < depthMm; gy += gridStep) gridYs.push(gy);

  return (
    <div
      class="dlg-back"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) p.onClose();
      }}
    >
      <div
        class="dlg print-plate-dlg"
        role="dialog"
        aria-label={t('printPlate.title')}
        data-testid="print-plate-dialog"
      >
        <div class="dlg-head print-plate-head">
          <Icon name="print-plate" size={18} />
          <b>{t('printPlate.title')}</b>
          <button type="button" class="btn ghost dlg-x" data-testid="print-plate-x" aria-label={t('printPlate.close')} title={t('printPlate.close')} onClick={p.onClose}>
            <Icon name="close" size={16} />
          </button>
        </div>

        <div class="print-plate-body">
          <div class="print-plate-preview-col">
            <div class="print-plate-svg-wrap">
              <svg
                ref={svgRef}
                class="print-plate-svg"
                viewBox={`0 0 ${vbW} ${vbH}`}
                role="img"
                aria-label={t('printPlate.preview')}
                data-testid="print-plate-svg"
              >
                {/* Build plate rectangle */}
                <rect
                  x={pad}
                  y={pad}
                  width={widthMm}
                  height={depthMm}
                  rx={3}
                  fill="#161b22"
                  stroke={layout.overflowCount > 0 ? '#e5534b' : '#4b5563'}
                  stroke-width={Math.max(1.2, widthMm / 180)}
                />
                {/* Bed grid lines */}
                {gridXs.map((gx) => (
                  <line
                    key={`gx-${gx}`}
                    x1={pad + gx}
                    y1={pad}
                    x2={pad + gx}
                    y2={pad + depthMm}
                    stroke="#28303d"
                    stroke-width={Math.max(0.5, widthMm / 360)}
                  />
                ))}
                {gridYs.map((gy) => (
                  <line
                    key={`gy-${gy}`}
                    x1={pad}
                    y1={pad + gy}
                    x2={pad + widthMm}
                    y2={pad + gy}
                    stroke="#28303d"
                    stroke-width={Math.max(0.5, widthMm / 360)}
                  />
                ))}
                {/* Usable margin guide */}
                {layout.marginMm > 0 && widthMm > layout.marginMm * 2 && depthMm > layout.marginMm * 2 ? (
                  <rect
                    x={pad + layout.marginMm}
                    y={pad + layout.marginMm}
                    width={widthMm - layout.marginMm * 2}
                    height={depthMm - layout.marginMm * 2}
                    fill="none"
                    stroke="#3b4454"
                    stroke-dasharray="4 3"
                    stroke-width={Math.max(0.6, widthMm / 320)}
                  />
                ) : null}
                {/* Placed bodies (flip Y so bed Y=0 is at the front/bottom of the SVG) */}
                {layout.placed.map((b, i) => {
                  const fill = b.color || DEFAULT_BODY_FILLS[i % DEFAULT_BODY_FILLS.length];
                  const rx = pad + b.x;
                  const ry = pad + (depthMm - b.y - b.depth);
                  // labels are 11 CSS px whatever the bed size, so they stay readable on a phone; a part too small for its label gets it above
                  const scale = svgPx > 0 ? svgPx / vbW : 1.3;
                  const fontSize = 11 / scale;
                  const inside = b.width * scale >= 26 && b.depth * scale >= 18;
                  const isSel = sel === b.id;
                  const isOver = overlapping.has(b.id);
                  return (
                    <g
                      key={b.id}
                      data-testid={`plate-body-rect-${b.id}`}
                      style="cursor: grab;"
                      onPointerDown={(ev) => onPartDown(ev as PointerEvent, b.id)}
                      onPointerMove={(ev) => onPartMove(ev as PointerEvent)}
                      onPointerUp={onPartUp}
                      onPointerCancel={onPartUp}
                    >
                      <rect
                        x={rx + b.width / 2 - Math.max(b.width, 30 / scale) / 2}
                        y={ry + b.depth / 2 - Math.max(b.depth, 30 / scale) / 2}
                        width={Math.max(b.width, 30 / scale)}
                        height={Math.max(b.depth, 30 / scale)}
                        fill="transparent"
                      />
                      <rect
                        x={rx}
                        y={ry}
                        width={Math.max(1, b.width)}
                        height={Math.max(1, b.depth)}
                        fill={fill}
                        fill-opacity={isSel ? 0.95 : 0.72}
                        stroke={isOver ? '#e5534b' : isSel ? '#ffffff' : '#e6edf3'}
                        stroke-width={isSel || isOver ? Math.max(1.6, 3 / scale) : Math.max(0.7, widthMm / 280)}
                        rx={1.5}
                      />
                      <text
                        x={inside ? rx + b.width / 2 : rx}
                        y={inside ? ry + b.depth / 2 : ry - fontSize * 0.4}
                        text-anchor={inside ? 'middle' : 'start'}
                        dominant-baseline={inside ? 'central' : 'auto'}
                        fill="#ffffff"
                        font-size={fontSize}
                        font-family="system-ui, sans-serif"
                        stroke="#0d1117"
                        stroke-width={fontSize * 0.18}
                        paint-order="stroke"
                        pointer-events="none"
                      >
                        {b.name}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            <div class="print-plate-tools" data-testid="print-plate-tools">
              <span class="print-plate-tip">{sel && layout.placed.some((x) => x.id === sel) ? t('printPlate.selected', { name: p.bodies.find((x) => x.id === sel)?.name ?? '' }) : t('printPlate.tapHint')}</span>
              <button type="button" class="btn" data-testid="print-plate-turn" disabled={!sel || !layout.placed.some((x) => x.id === sel)} onClick={turnSel}><Icon name="rotate" size={14} />{t('printPlate.turn')}</button>
              <button type="button" class="btn ghost" data-testid="print-plate-arrange" disabled={Object.keys(edits).length === 0} onClick={arrangeAgain}><Icon name="refresh" size={14} />{t('printPlate.arrange')}</button>
            </div>

            <Note id="summary">
              <span class="print-plate-summary" data-testid="print-plate-summary">
                <span>{t('printPlate.summary', { fitted: layout.fittedCount, total: layout.totalIncluded, util: Math.round(layout.utilization * 100) })}</span>
                {layout.usedBounds ? (
                  <span>{t('printPlate.bounds', { width: Math.round(layout.usedBounds.width * 10) / 10, depth: Math.round(layout.usedBounds.depth * 10) / 10 })}</span>
                ) : null}
              </span>
            </Note>
            {overlapping.size > 0 ? (
              <Warn id="overlap"><span data-testid="print-plate-overlap">{t('printPlate.overlapWarn', { count: overlapping.size })}</span></Warn>
            ) : null}
            {layout.overflowCount > 0 ? (
              <Warn error id="overflow"><span data-testid="print-plate-overflow">{t('printPlate.overflowWarn', { count: layout.overflowCount, width: widthMm, depth: depthMm })}</span></Warn>
            ) : null}
          </div>

          <div class="print-plate-controls-col fedit">
            <EditorSection id="printPlate.bed" title={t('printPlate.preset')} summary={`${widthMm} × ${depthMm} mm`}>
              <label class="fedit-fld" data-path="preset">
                <span class="fedit-fld-label">{t('printPlate.bedModel')}</span>
                <select data-testid="print-plate-preset" value={presetId} onChange={(e) => onPresetChange((e.currentTarget as HTMLSelectElement).value)}>
                  {PRINTER_BED_PRESETS.map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      {pr.id === 'custom' ? pr.name : `${pr.name} (${pr.widthMm} × ${pr.depthMm})`}
                    </option>
                  ))}
                </select>
              </label>
              <NumField name="bed-width" label={t('printPlate.width')} unit="mm" plain min={20} value={bedWidth} onChange={onWidthInput} />
              <NumField name="bed-depth" label={t('printPlate.depth')} unit="mm" plain min={20} value={bedDepth} onChange={onDepthInput} />
              <NumField name="spacing" label={t('printPlate.spacing')} unit="mm" plain min={0} value={spacing} onChange={(v) => setSpacing(positive(v, spacingMm, true))} />
              <CheckField name="rotate90" label={t('printPlate.rotate90')} value={allowRotate90} onChange={setAllowRotate90} />
            </EditorSection>

            <EditorSection id="printPlate.bodies" title={t('printPlate.bodies')} summary={t('printPlate.summary', { fitted: layout.fittedCount, total: layout.totalIncluded, util: Math.round(layout.utilization * 100) })}>
            <div class="print-plate-bodies" data-testid="print-plate-bodies">
              {p.bodies.map((b) => {
                const isInc = included[b.id] ?? true;
                const isFlat = layFlat[b.id] ?? true;
                const placed = placedById.get(b.id);
                const over = overflowById.get(b.id);
                const item = placed ?? over;
                return (
                  <div
                    key={b.id}
                    class={`print-plate-row${over ? ' is-overflow' : ''}${!isInc ? ' is-excluded' : ''}${sel === b.id ? ' is-selected' : ''}`}
                    data-testid={`plate-body-row-${b.id}`}
                    onClick={() => setSel(b.id)}
                  >
                    <input
                      type="checkbox"
                      aria-label={b.name}
                      data-testid={`plate-include-${b.id}`}
                      checked={isInc}
                      onChange={(e) =>
                        setIncluded((prev) => ({
                          ...prev,
                          [b.id]: (e.currentTarget as HTMLInputElement).checked,
                        }))
                      }
                    />
                    <div class="print-plate-row-info">
                      <span class="print-plate-row-name">{b.name}</span>
                      {item ? (
                        <span class="print-plate-row-dims">
                          {`${Math.round(item.width * 10) / 10} × ${Math.round(item.depth * 10) / 10} × ${Math.round(item.height * 10) / 10} mm`}
                        </span>
                      ) : null}
                    </div>
                    <label class="fedit-fld bool print-plate-flat" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        data-testid={`plate-layflat-${b.id}`}
                        checked={isFlat}
                        disabled={!isInc}
                        onChange={(e) =>
                          setLayFlat((prev) => ({
                            ...prev,
                            [b.id]: (e.currentTarget as HTMLInputElement).checked,
                          }))
                        }
                      />
                      <span class="fedit-fld-label">{t('printPlate.layFlat')}</span>
                    </label>
                    {!isInc ? (
                      <span class="print-plate-badge excluded">{t('printPlate.excluded')}</span>
                    ) : over ? (
                      <span class="print-plate-badge overflow">
                        {over.overflowReason === 'too-large' ? t('printPlate.tooLarge') : t('printPlate.overflow')}
                      </span>
                    ) : overlapping.has(b.id) ? (
                      <span class="print-plate-badge overflow">{t('printPlate.overlaps')}</span>
                    ) : (
                      <span class="print-plate-badge">{t('printPlate.fits')}</span>
                    )}
                  </div>
                );
              })}
            </div>
            </EditorSection>
          </div>
        </div>

        <div class="print-plate-actions">
          {slicers.length > 0 ? (
            <div class="print-plate-slicer-group fedit">
              <label class="fedit-fld" data-path="slicer">
                <span class="fedit-fld-label">{t('printPlate.slicer')}</span>
                <select data-testid="print-plate-slicer-select" value={selectedSlicer} onChange={(e) => setSelectedSlicer((e.currentTarget as HTMLSelectElement).value)}>
                  {slicers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
            </div>
          ) : null}
          <button type="button" class="btn" data-testid="print-plate-close" onClick={p.onClose}>{t('printPlate.close')}</button>
          <button type="button" class={'btn' + (sendable ? '' : ' primary')} data-testid="print-plate-export" disabled={busy || layout.fittedCount === 0} onClick={() => void handleExport()}>
            {t('printPlate.exportPlate')}
          </button>
          {slicers.length > 0 ? (
            <button type="button" class="btn primary" data-testid="print-plate-send" disabled={busy || layout.fittedCount === 0} onClick={() => void handleSend()}>
              {t('printPlate.sendToSlicer')}
            </button>
          ) : canShareFile(null) ? (
            <button type="button" class="btn primary" data-testid="print-plate-share" disabled={busy || layout.fittedCount === 0 || !shareFile} title={t('printPlate.shareTip')} onClick={handleShare}>
              {t('printPlate.share')}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
