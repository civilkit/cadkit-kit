// The "wire frame" mode of the Wire mesh panel: single wires all over the skin, made into tube bodies, with a cut list.
import type { JSX } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { Button, ButtonRow, EditorSection, Facts, Note, SelectField, Warn } from '@kit/ui';
import { zipSync } from 'fflate';
import { meshToStl } from '@kit/io';
import { t } from '../i18n';
import { cutList, cutListCsv, frameWires, PATTERNS, stepCurves, tubes, type Frame, type FramePattern } from './frame';
import { mass, metres, Num, Placement, WireFields } from './fields';
import { frontOf, MATERIALS, type MeshSettings } from './settings';
import { templateDxf, templatePages, templatePdf, templateSvgs } from './templates';
import { add, bounds, len, mul, sub, Tree, type Surface, type V3 } from './surface';
import type { MeshHost } from './WireMeshPanel';

/** Bending templates on A4 for more wires than this would be hundreds of pages. */
const TEMPLATE_MAX = 600;

export function FrameSection({ host, surface, s, change, stem, bodyField }: { host: MeshHost; surface: Surface | null; s: MeshSettings; change(p: Partial<MeshSettings>): void; stem: string; bodyField: JSX.Element }): JSX.Element {
  const [made, setMade] = useState<{ frame: Frame } | { error: string } | null>(null);
  // the patterns over a whole skin can take a moment: show that first, and only work out the last change
  useEffect(() => {
    setMade(null);
    const timer = setTimeout(() => {
      try {
        if (!surface) throw new Error('noSurface');
        setMade({ frame: frameWires(surface, { pattern: s.framePattern, spacing: s.spacing, front: frontOf(s), up: host.view().up, angle: s.angle, start: s.start, edges: s.framePattern === 'edges' ? host.edges() : undefined }) });
      } catch (e) { setMade({ error: (e as Error).message }); }
    }, 60);
    return () => clearTimeout(timer);
  }, [surface, s.framePattern, s.spacing, s.side, s.view, s.angle, s.start]);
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

  const tooMany = !!frame && frame.wires.length > TEMPLATE_MAX;
  const noFrame = frame ? undefined : t('wireMesh.needFrame');
  return (
    <>
      <EditorSection id="wm.frame" title={t('wireMesh.sec.setup')} summary={t(`wireMesh.pattern.${s.framePattern}`)} help={t(`wireMesh.patternNote.${s.framePattern}`)}>
        {bodyField}
        <SelectField name="framePattern" label={t('wireMesh.patternKind')} value={s.framePattern} options={PATTERNS.map((p) => [p, t(`wireMesh.pattern.${p}`)])} onChange={(v) => change({ framePattern: v as FramePattern })} />
        {s.framePattern !== 'edges' ? <Num name="spacing" label={t('wireMesh.spacing')} unit="mm" value={s.spacing} set={(v) => { if (v > 0) change({ spacing: v }); }} /> : null}
        <WireFields s={s} change={change} />
      </EditorSection>
      {s.framePattern === 'grid' ? <Placement host={host} s={s} change={change} /> : null}
      <EditorSection id="wm.frameResults" title={t('wireMesh.sec.results')} summary={list ? t('wireMesh.sum.results', { n: String(list.rows.length), length: metres(list.total) }) : undefined}>
        {!made ? <Note id="working">{t('wireMesh.working')}</Note> : null}
        {made && 'error' in made ? <Warn error id="error">{t(`wireMesh.error.${made.error}`)}</Warn> : null}
        {list ? <Facts rows={[[t('wireMesh.wires'), list.rows.length, 'wires'], [t('wireMesh.length'), metres(list.total), 'length'], [t('wireMesh.weight'), mass(list.weight), 'weight'], [t('wireMesh.joints'), list.joints, 'joints']]} /> : null}
      </EditorSection>
      <EditorSection id="wm.frameOut" title={t('wireMesh.sec.output')} help={t('wireMesh.help.output')}>
        <Button kind="primary" block act="addBodies" disabled={!frame} title={noFrame} onClick={addBodies}>{t('wireMesh.addBodies')}</Button>
        <ButtonRow>
          <Button act="stl" disabled={!frame} title={noFrame} onClick={stl}>STL</Button>
          <Button act="step" disabled={!frame} title={noFrame} onClick={() => frame && host.save(`${stem}-wire-lines.step`, stepCurves(frame.wires, `${stem} wire lines`), 'model/step')}>{t('wireMesh.stepLines')}</Button>
          <Button act="cutlist" disabled={!list} title={noFrame} onClick={() => list && host.save(`${stem}-cut-list.csv`, cutListCsv(list), 'text/csv')}>{t('wireMesh.cutList')}</Button>
        </ButtonRow>
      </EditorSection>
      <EditorSection id="wm.templates" title={t('wireMesh.templates')} defaultClosed help={t('wireMesh.templatesNote')}>
        <ButtonRow>
          {(['pdf', 'svg', 'dxf'] as const).map((k) => <Button key={k} act={`tpl-${k}`} disabled={!frame || tooMany} title={tooMany ? t('wireMesh.templatesTooMany') : noFrame} onClick={() => templates(k)}>{k.toUpperCase()}</Button>)}
        </ButtonRow>
        {tooMany ? <Note id="tooMany">{t('wireMesh.templatesTooMany')}</Note> : null}
      </EditorSection>
    </>
  );
}
