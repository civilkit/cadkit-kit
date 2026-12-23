// The "wire frame" mode of the Wire mesh panel: single wires all over the skin, made into tube bodies, with a cut list.
import type { JSX } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { zipSync } from 'fflate';
import { meshToStl } from '@kit/io';
import { t } from '../i18n';
import { cutList, cutListCsv, frameWires, PATTERNS, stepCurves, tubes, type Frame, type FramePattern } from './frame';
import { frontOf, MATERIALS, type MeshSettings } from './settings';
import { templateDxf, templatePages, templatePdf, templateSvgs } from './templates';
import { add, bounds, len, mul, sub, Tree, type Surface, type V3 } from './surface';
import type { MeshHost } from './WireMeshPanel';

const metres = (mm: number) => `${(mm / 1000).toFixed(mm < 10000 ? 2 : 1)} m`;
const mass = (g: number) => (g < 1000 ? `${g.toFixed(g < 10 ? 1 : 0)} g` : `${(g / 1000).toFixed(2)} kg`);

export function FrameSection({ host, surface, s, change, stem }: { host: MeshHost; surface: Surface | null; s: MeshSettings; change(p: Partial<MeshSettings>): void; stem: string }): JSX.Element {
  const [made, setMade] = useState<{ frame: Frame } | { error: string } | null>(null);
  // the patterns over a whole skin can take a moment: show that first, and only work out the last change
  useEffect(() => {
    setMade(null);
    const timer = setTimeout(() => {
      try {
        if (!surface) throw new Error('noSurface');
        setMade({ frame: frameWires(surface, { pattern: s.framePattern, spacing: s.spacing, front: frontOf(s), up: host.view().up, edges: s.framePattern === 'edges' ? host.edges() : undefined }) });
      } catch (e) { setMade({ error: (e as Error).message }); }
    }, 60);
    return () => clearTimeout(timer);
  }, [surface, s.framePattern, s.spacing, s.side, s.view]);
  const frame = made && 'frame' in made ? made.frame : null;
  const list = useMemo(() => (frame ? cutList(frame.wires, s.wire, MATERIALS[s.material], frame.joints) : null), [frame, s.wire, s.material]);

  useEffect(() => {
    if (!frame || !surface) { host.overlay(null); return; }
    const bb = bounds(surface.verts), lift = len(sub(bb.max, bb.min)) * 0.002;
    const tree = new Tree(surface.verts, surface.tris);
    const on = (p: V3) => add(p, mul(tree.nearest(p).normal, lift));
    host.overlay(frame.wires.map((w) => {
      const points = (w.closed ? [...w.points, w.points[0]!] : w.points).map(on);
      return { points, ratios: points.map(() => 0), color: (w.rim ? [0.85, 0.35, 0.05] : [0.05, 0.3, 0.85]) as [number, number, number] };
    }));
  }, [frame]);

  const addBodies = () => { if (frame) host.addMesh(t('wireMesh.frameName', { pattern: t(`wireMesh.pattern.${s.framePattern}`) }), tubes(frame.wires, s.wire)); };
  const stl = () => { if (frame) { const m = tubes(frame.wires, s.wire); const flat = new Float32Array(m.indices.length * 3); m.indices.forEach((i, k) => flat.set(m.vertices.subarray(3 * i, 3 * i + 3), 3 * k)); host.save(`${stem}-wire-frame.stl`, meshToStl({ positions: flat }, { name: 'wire frame' }).data as Uint8Array, 'model/stl'); } };

  const templates = (kind: 'pdf' | 'svg' | 'dxf') => {
    if (!frame) return;
    const pages = templatePages(frame.wires, s.wire), name = `${stem}-bending-templates`;
    if (kind === 'pdf') host.save(`${name}.pdf`, templatePdf(pages), 'application/pdf');
    else if (kind === 'dxf') host.save(`${name}.dxf`, templateDxf(pages), 'application/dxf');
    else host.save(`${name}.zip`, zipSync(Object.fromEntries(templateSvgs(pages).map((svg, i) => [`page-${i + 1}.svg`, new TextEncoder().encode(svg)]))), 'application/zip');
  };

  return (
    <>
      <div class="wm-sec fedit-sec-fields">
        <label class="fedit-fld"><span class="fedit-fld-label">{t('wireMesh.patternKind')}</span>
          <select data-wm="framePattern" value={s.framePattern} onChange={(e) => change({ framePattern: (e.currentTarget as HTMLSelectElement).value as FramePattern })}>{PATTERNS.map((p) => <option key={p} value={p}>{t(`wireMesh.pattern.${p}`)}</option>)}</select></label>
        {s.framePattern !== 'edges' ? (
          <label class="fedit-fld"><span class="fedit-fld-label">{t('wireMesh.spacing')}</span>
            <span class="wm-num"><input type="number" data-wm="spacing" value={s.spacing} onChange={(e) => { const v = Number((e.currentTarget as HTMLInputElement).value); if (v > 0) change({ spacing: v }); }} /><small>mm</small></span></label>
        ) : null}
        <small class="fedit-note">{t(`wireMesh.patternNote.${s.framePattern}`)}</small>
      </div>
      {!made ? <div class="wm-sec fedit-note" role="status">{t('wireMesh.working')}</div> : null}
      {made && 'error' in made ? <div class="wm-sec fedit-warn" role="alert" data-wm="error">{t(`wireMesh.error.${made.error}`)}</div> : null}
      {list ? (
        <div class="wm-sec">
          <dl class="wm-facts">
            <dt>{t('wireMesh.wires')}</dt><dd data-wm="wires">{list.rows.length}</dd>
            <dt>{t('wireMesh.length')}</dt><dd data-wm="length">{metres(list.total)}</dd>
            <dt>{t('wireMesh.weight')}</dt><dd data-wm="weight">{mass(list.weight)}</dd>
            <dt>{t('wireMesh.joints')}</dt><dd data-wm="joints">{list.joints}</dd>
          </dl>
        </div>
      ) : null}
      <div class="wm-sec fedit-sec-fields">
        <strong>{t('wireMesh.templates')}</strong>
        <small class="fedit-note">{t('wireMesh.templatesNote')}</small>
        <div class="wm-row">
          {(['pdf', 'svg', 'dxf'] as const).map((k) => <button type="button" key={k} data-wm={`tpl-${k}`} disabled={!frame || frame.wires.length > 600} onClick={() => templates(k)}>{k.toUpperCase()}</button>)}
        </div>
        {frame && frame.wires.length > 600 ? <small class="fedit-note">{t('wireMesh.templatesTooMany')}</small> : null}
      </div>
      <div class="wm-sec fedit-sec-fields">
        <button type="button" data-wm="addBodies" disabled={!frame} onClick={addBodies}>{t('wireMesh.addBodies')}</button>
        <div class="wm-row">
          <button type="button" data-wm="stl" disabled={!frame} onClick={stl}>STL</button>
          <button type="button" data-wm="step" disabled={!frame} onClick={() => frame && host.save(`${stem}-wire-lines.step`, stepCurves(frame.wires, `${stem} wire lines`), 'model/step')}>{t('wireMesh.stepLines')}</button>
          <button type="button" data-wm="cutlist" disabled={!list} onClick={() => list && host.save(`${stem}-cut-list.csv`, cutListCsv(list), 'text/csv')}>{t('wireMesh.cutList')}</button>
        </div>
      </div>
    </>
  );
}
