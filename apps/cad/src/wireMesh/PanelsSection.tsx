// The "flat panels" mode of the Wire mesh panel: the skin cut into panels, each laid flat at full size, coloured by how much it must stretch.
import type { JSX } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { Button, ButtonRow, CheckField, EditorSection, Facts, Note, SegField, Warn } from '@kit/ui';
import { t } from '../i18n';
import { toDxf } from '../drawing/output';
import { toSvg } from '../drawing/render';
import { flatPanels, mapToPanels, panelPrims, SPLITS, type Flattened, type Split } from './flat';
import { frameWires } from './frame';
import { Num } from './fields';
import { frontOf, type MeshSettings } from './settings';
import { add, bounds, len, mul, sub, Tree, type Surface, type V3 } from './surface';
import type { MeshHost } from './WireMeshPanel';

export function PanelsSection({ host, surface, s, change, stem, bodyField }: { host: MeshHost; surface: Surface | null; s: MeshSettings; change(p: Partial<MeshSettings>): void; stem: string; bodyField: JSX.Element }): JSX.Element {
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
    if (s.onPanels) { try { wires = frameWires(surface, { pattern: s.framePattern, spacing: s.spacing, front: frontOf(s), up: host.view().up, angle: s.angle, start: s.start, edges: s.framePattern === 'edges' ? host.edges() : undefined }).wires; } catch { wires = []; } }
    return mapToPanels(flat, wires);
  }, [flat, s.onPanels, s.framePattern, s.spacing, s.side, s.view, s.angle, s.start]);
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

  const worst = flat ? Math.max(...flat.panels.map((p) => p.maxStrain)) : 0;
  return (
    <>
      <EditorSection id="wm.panels" title={t('wireMesh.sec.setup')} summary={t(`wireMesh.split.${s.split}`)} help={t('wireMesh.flatHonest')}>
        {bodyField}
        <SegField name="split" label={t('wireMesh.seams')} value={s.split} choices={SPLITS} text={(x) => t(`wireMesh.split.${x}`)} onChange={(split) => change({ split: split as Split })} />
        <CheckField name="onPanels" label={t('wireMesh.onPanels')} sub={t(`wireMesh.pattern.${s.framePattern}`)} value={s.onPanels} onChange={(onPanels) => change({ onPanels })} />
      </EditorSection>
      <EditorSection id="wm.panelResults" title={t('wireMesh.sec.results')} summary={flat ? t('wireMesh.sum.panels', { n: String(flat.panels.length), max: (worst * 100).toFixed(0) }) : undefined} help={`${t('wireMesh.strainLegend')} ${t('wireMesh.panelHelp')}`}>
        {!made ? <Note id="working">{t('wireMesh.flattening')}</Note> : null}
        {made && 'error' in made ? <Warn error id="error">{t(`wireMesh.error.${made.error}`)}</Warn> : null}
        {sheet && flat ? (
          <>
            <svg class="wm-flat" data-wm="preview" viewBox={`0 0 ${sheet.size[0]} ${sheet.size[1]}`} role="img" aria-label={t('wireMesh.flatPreview')}>
              {sheet.prims.map((p, i) => (p.t === 'poly'
                ? (p.fill ? <polygon key={i} points={p.pts.join(' ')} fill={p.tag!.id} stroke={p.tag!.id} stroke-width="0.3" />
                  : <polyline key={i} points={(p.closed ? [...p.pts, p.pts[0]!, p.pts[1]!] : p.pts).join(' ')} fill="none" stroke={p.layer === 'thin' ? 'var(--accent)' : 'var(--text)'} stroke-width={p.layer === 'thin' ? 1 : 1.2} vector-effect="non-scaling-stroke" />)
                : null))}
            </svg>
            <div data-wm="panelList"><Facts rows={flat.panels.map((p, i) => [t('wireMesh.panelN', { n: String(i + 1) }), t('wireMesh.panelStrain', { mean: (p.meanStrain * 100).toFixed(1), max: (p.maxStrain * 100).toFixed(0) }), `panel${i + 1}`])} /></div>
          </>
        ) : null}
      </EditorSection>
      <EditorSection id="wm.panelOut" title={t('wireMesh.flatExport')} help={t('wireMesh.help.flatExport')}>
        <Num name="allowance" label={t('wireMesh.allowance')} unit="mm" min={0} value={s.allowance} set={(v) => { if (v >= 0) change({ allowance: v }); }} />
        <ButtonRow>
          <Button act="flat-svg" disabled={!flat} onClick={() => save('svg')}>SVG</Button>
          <Button act="flat-dxf" disabled={!flat} onClick={() => save('dxf')}>DXF</Button>
        </ButtonRow>
      </EditorSection>
    </>
  );
}
