// The "flat panels" mode of the Wire mesh panel: the skin cut into panels, each laid flat at full size, coloured by how much it must stretch.
import type { JSX } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { t } from '../i18n';
import { toDxf } from '../drawing/output';
import { toSvg } from '../drawing/render';
import { flatPanels, mapToPanels, panelPrims, SPLITS, type Flattened, type Split } from './flat';
import { frameWires } from './frame';
import { frontOf, type MeshSettings } from './settings';
import { add, bounds, len, mul, sub, Tree, type Surface, type V3 } from './surface';
import type { MeshHost } from './WireMeshPanel';

export function PanelsSection({ host, surface, s, change, stem }: { host: MeshHost; surface: Surface | null; s: MeshSettings; change(p: Partial<MeshSettings>): void; stem: string }): JSX.Element {
  const [made, setMade] = useState<{ flat: Flattened } | { error: string } | null>(null);
  useEffect(() => {
    setMade(null);
    const timer = setTimeout(() => {
      try {
        if (!surface) throw new Error('noSurface');
        setMade({ flat: flatPanels(surface, s.split) });
      } catch (e) { setMade({ error: (e as Error).message }); }
    }, 60);
    return () => clearTimeout(timer);
  }, [surface, s.split]);
  const flat = made && 'flat' in made ? made.flat : null;
  // the wire pattern of the other tab, drawn across the panels
  const lines = useMemo(() => {
    if (!flat || !surface) return [];
    let wires: ReturnType<typeof frameWires>['wires'] = [];
    if (s.onPanels) { try { wires = frameWires(surface, { pattern: s.framePattern, spacing: s.spacing, front: frontOf(s), up: host.view().up, edges: s.framePattern === 'edges' ? host.edges() : undefined }).wires; } catch { wires = []; } }
    return mapToPanels(flat, wires);
  }, [flat, s.onPanels, s.framePattern, s.spacing]);
  const sheet = useMemo(() => (flat ? panelPrims(flat, lines, true) : null), [flat, lines]);

  useEffect(() => {
    if (!flat || !surface) { host.overlay(null); return; }
    const bb = bounds(surface.verts), lift = len(sub(bb.max, bb.min)) * 0.002;
    const tree = new Tree(surface.verts, surface.tris);
    const on = (p: V3) => add(p, mul(tree.nearest(p).normal, lift));
    host.overlay(flat.panels.flatMap((p) => p.outline.map((loop) => {
      const points = [...loop, loop[0]!].map((i) => on(p.verts[i]!));
      return { points, ratios: points.map(() => 0), color: [0.85, 0.1, 0.1] as [number, number, number] };
    })));
  }, [flat]);

  const save = (kind: 'svg' | 'dxf') => {
    if (!flat) return;
    const { prims, size } = panelPrims(flat, lines, false, s.allowance);
    host.save(`${stem}-flat-panels.${kind}`, kind === 'svg' ? toSvg(prims, size) : toDxf(prims, size), kind === 'svg' ? 'image/svg+xml' : 'application/dxf');
  };

  return (
    <>
      <div class="wm-sec fedit-sec-fields">
        <label class="fedit-fld"><span class="fedit-fld-label">{t('wireMesh.seams')}</span>
          <select data-wm="split" value={s.split} onChange={(e) => change({ split: (e.currentTarget as HTMLSelectElement).value as Split })}>{SPLITS.map((x) => <option key={x} value={x}>{t(`wireMesh.split.${x}`)}</option>)}</select></label>
        <label class="wm-row"><input type="checkbox" data-wm="onPanels" checked={s.onPanels} onChange={(e) => change({ onPanels: (e.currentTarget as HTMLInputElement).checked })} /> {t('wireMesh.onPanels', { pattern: t(`wireMesh.pattern.${s.framePattern}`) })}</label>
        <small class="fedit-note" data-wm="honest">{t('wireMesh.flatHonest')}</small>
      </div>
      {!made ? <div class="wm-sec fedit-note" role="status">{t('wireMesh.flattening')}</div> : null}
      {made && 'error' in made ? <div class="wm-sec fedit-warn" role="alert" data-wm="error">{t(`wireMesh.error.${made.error}`)}</div> : null}
      {sheet && flat ? (
        <div class="wm-sec">
          <svg class="wm-flat" data-wm="preview" viewBox={`0 0 ${sheet.size[0]} ${sheet.size[1]}`} role="img" aria-label={t('wireMesh.flatPreview')}>
            {sheet.prims.map((p, i) => (p.t === 'poly'
              ? (p.fill ? <polygon key={i} points={p.pts.join(' ')} fill={p.tag!.id} stroke={p.tag!.id} stroke-width="0.3" />
                : <polyline key={i} points={(p.closed ? [...p.pts, p.pts[0]!, p.pts[1]!] : p.pts).join(' ')} fill="none" stroke={p.layer === 'thin' ? '#1757c2' : '#222'} stroke-width={p.layer === 'thin' ? 1 : 1.2} vector-effect="non-scaling-stroke" />)
              : null))}
          </svg>
          <small class="fedit-note">{t('wireMesh.strainLegend')}</small>
          <ul class="wm-panels" data-wm="panels">{flat.panels.map((p, i) => <li key={i}>{t('wireMesh.panelLine', { n: String(i + 1), mean: (p.meanStrain * 100).toFixed(1), max: (p.maxStrain * 100).toFixed(0) })}</li>)}</ul>
        </div>
      ) : null}
      <div class="wm-sec fedit-sec-fields">
        <strong>{t('wireMesh.flatExport')}</strong>
        <label class="fedit-fld"><span class="fedit-fld-label">{t('wireMesh.allowance')}</span>
          <span class="wm-num"><input type="number" data-wm="allowance" min="0" value={s.allowance} onChange={(e) => { const v = Number((e.currentTarget as HTMLInputElement).value); if (v >= 0) change({ allowance: v }); }} /><small>mm</small></span></label>
        <div class="wm-row">
          <button type="button" data-wm="flat-svg" disabled={!flat} onClick={() => save('svg')}>SVG</button>
          <button type="button" data-wm="flat-dxf" disabled={!flat} onClick={() => save('dxf')}>DXF</button>
        </div>
      </div>
    </>
  );
}
