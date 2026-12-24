// Evaluate > Wire mesh: how square mesh sits on a body, what it takes, and the files to make it (the flat blank, a printable former).
import type { JSX } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { Button, ButtonRow, EditorSection, Facts, Note, PanelCard, SegField, Warn } from '@kit/ui';
import { zipSync } from 'fflate';
import { meshToStl } from '@kit/io';
import { t } from '../i18n';
import { blankDxf, blankSvg } from './blank';
import { coverFrame, drape, edgeSkew, netEdges, type Net } from './drape';
import { formerPieces, type Piece } from './former';
import { FrameSection } from './FrameSection';
import { PanelsSection } from './PanelsSection';
import { readPattern, wrapPattern } from './pattern';
import { wireReport } from './report';
import { BodyField, mass, metres, Num, Placement, WireFields } from './fields';
import { frontOf, MATERIALS, PATTERN_KEPT, readSettings, type MeshSettings } from './settings';
import { add, bounds, len, mul, sub, surfaceOf, Tree, type Surface, type V3 } from './surface';
import './wireMesh.css';

export interface MeshLine { points: number[][]; ratios: number[]; color?: [number, number, number] }
/** What the panel needs from the app. */
export interface MeshHost {
  bodies(): Array<{ name: string; positions: ArrayLike<number> }>;
  /** changes when the bodies do */
  key(): unknown;
  load(): unknown;
  store(s: MeshSettings): void;
  view(): { toViewer: V3; up: V3 };
  overlay(lines: MeshLine[] | null): void;
  /** call back with the next point clicked on the part; null stops asking */
  pick(found: ((point: V3 | null) => void) | null): void;
  save(name: string, data: string | Uint8Array, mime: string): void;
  openSvg(): Promise<{ name: string; text: string } | null>;
  /** the SubD cage's edges, else the body's edges */
  edges(): V3[][];
  /** add the wires to the document as a mesh body (undoable) */
  addMesh(name: string, mesh: { vertices: Float32Array; indices: Uint32Array }): void;
  close(): void;
}

/** Green at square, yellow at 25 degrees of skew, red from 40 (the overlay colours 0, 1 and 2). */
const ratio = (skew: number): number => (skew <= 25 ? skew / 25 : 1 + (skew - 25) / 15);
const MODES = ['drape', 'frame', 'panels'] as const;

export function WireMeshPanel({ host }: { host: MeshHost }): JSX.Element {
  const bodies = useMemo(() => host.bodies(), [host.key()]);
  const [s, setS] = useState<MeshSettings>(() => {
    const first = bodies[0];
    const pts: V3[] = [];
    if (first) for (let i = 0; i < first.positions.length; i += 3) pts.push([first.positions[i]!, first.positions[i + 1]!, first.positions[i + 2]!]);
    const bb = first ? bounds(pts) : null;
    return readSettings(host.load(), { body: first?.name ?? '', view: host.view().toViewer, diag: bb ? len(sub(bb.max, bb.min)) : 100 });
  });
  const [pieces, setPieces] = useState<Piece[] | null>(null);
  const [busy, setBusy] = useState(false);
  const change = (patch: Partial<MeshSettings>) => {
    const next = { ...s, ...patch };
    setS(next); setPieces(null);
    host.store(next.pattern && next.pattern.text.length > PATTERN_KEPT ? { ...next, pattern: null } : next);
  };

  const body = bodies.find((b) => b.name === s.body) ?? bodies[0];
  const surface = useMemo<Surface | null>(() => { try { return body ? surfaceOf(body.positions) : null; } catch { return null; } }, [body?.positions]);
  const result = useMemo<{ net: Net } | { error: string }>(() => {
    if (!surface) return { error: 'noSurface' };
    if (!(s.cell > 0) || !(s.wire > 0) || s.wire >= s.cell / 2) return { error: 'badSize' };
    try { return { net: drape(surface, { cell: s.cell, wire: s.wire, frame: coverFrame(frontOf(s), host.view().up, s.angle), start: s.start }) }; }
    catch (e) { return { error: (e as Error).message }; }
  }, [surface, s.cell, s.wire, s.side, s.view, s.angle, s.start]);
  const net = 'net' in result ? result.net : null;
  const report = net ? wireReport(net, MATERIALS[s.material]) : null;
  const drawing = useMemo(() => (s.pattern ? readPattern(s.pattern.text) : null), [s.pattern?.text]);
  const wrapped = useMemo(() => (net && s.pattern && drawing && !drawing.error ? wrapPattern(net, drawing.lines, s.pattern) : null), [net, drawing, s.pattern?.scale, s.pattern?.x, s.pattern?.y]);
  const flat = wrapped?.runs.map((r) => r.flat);
  const loadPattern = () => void host.openSvg().then((file) => { if (file) change({ pattern: { name: file.name, text: file.text, scale: s.pattern?.scale ?? 1, x: s.pattern?.x ?? 0, y: s.pattern?.y ?? 0 } }); });
  const moved = (patch: Partial<NonNullable<MeshSettings['pattern']>>) => change({ pattern: { ...s.pattern!, ...patch } });

  useEffect(() => {
    if (s.mode !== 'drape') return;
    if (!net || !surface) { host.overlay(null); return; }
    const bb = bounds(surface.verts), lift = net.wire / 2 + len(sub(bb.max, bb.min)) * 0.0015;
    const tree = new Tree(surface.verts, surface.tris);
    // a wire bends with the surface between its crossings: a straight stroke would dip inside the part
    const on = (p: V3) => { const hit = tree.nearest(p); return add(hit.point, mul(hit.normal, lift - net.wire / 2)); };
    const wires: MeshLine[] = netEdges(net).map(([a, b]) => {
      const p = net.nodes.get(a)!, d = sub(net.nodes.get(b)!, p), r = ratio(edgeSkew(net, a, b));
      return { points: [0, 1, 2, 3, 4].map((k) => on(add(p, mul(d, k / 4)))), ratios: [r, r, r, r, r] };
    });
    const drawn: MeshLine[] = (wrapped?.runs ?? []).map((r) => ({ points: r.on.map(on), ratios: r.on.map(() => 0), color: [0.05, 0.3, 0.85] }));
    host.overlay([...wires, ...drawn]);
  }, [net, wrapped, s.mode]);
  useEffect(() => () => { host.overlay(null); host.pick(null); }, []);

  const stem = (body?.name || 'part').replace(/[^\w.-]+/g, '-');
  const exportFormer = () => {
    if (!net || !surface || busy) return;
    setBusy(true); setPieces(null);
    // a large part takes some seconds: let the window show that first
    setTimeout(() => {
      try {
        const made = formerPieces(surface, net, { wall: s.wall, hole: s.hole, bed: s.bed });
        setPieces(made);
        const files = Object.fromEntries(made.map((p) => [`${p.name}.stl`, meshToStl({ positions: p.positions }, { name: p.name }).data as Uint8Array]));
        host.save(`${stem}-former.zip`, zipSync(files), 'application/zip');
      } finally { setBusy(false); }
    }, 30);
  };
  const caption = () => t('wireMesh.blankCaption', { cell: String(s.cell), wire: String(s.wire) });
  const bodyField = <BodyField bodies={bodies} value={body?.name ?? ''} change={change} />;
  const noNet = net ? undefined : t('wireMesh.needNet');

  return (
    <PanelCard id="wire-mesh" icon="wire-mesh" title={t('wireMesh.title')} onClose={() => host.close()}>
      <div class="fedit-sec wm-mode"><div class="fedit-sec-fields">
        <SegField name="mode" value={s.mode} choices={MODES} text={(m) => t(`wireMesh.mode.${m}`)} onChange={(mode) => change({ mode })} />
      </div></div>
      {s.mode === 'panels' ? <PanelsSection host={host} surface={surface} s={s} change={change} stem={stem} bodyField={bodyField} />
        : s.mode === 'frame' ? <FrameSection host={host} surface={surface} s={s} change={change} stem={stem} bodyField={bodyField} /> : (
          <>
            <EditorSection id="wm.setup" title={t('wireMesh.sec.setup')} summary={t('wireMesh.sum.setup', { cell: String(s.cell), wire: String(s.wire) })} help={t('wireMesh.help.drape')}>
              {bodyField}
              <Num name="cell" label={t('wireMesh.cell')} unit="mm" value={s.cell} set={(cell) => change({ cell })} />
              <WireFields s={s} change={change} />
            </EditorSection>
            <Placement host={host} s={s} change={change} />
            <EditorSection id="wm.results" title={t('wireMesh.sec.results')} summary={report ? t('wireMesh.sum.results', { n: String(report.wires), length: metres(report.length) }) : undefined} help={`${t('wireMesh.legend')} ${t('wireMesh.honest')}`}>
              {report ? (
                <>
                  <Facts rows={[
                    [t('wireMesh.wires'), report.wires, 'wires'],
                    [t('wireMesh.length'), metres(report.length), 'length'],
                    [t('wireMesh.weight'), mass(report.weight), 'weight'],
                    [t('wireMesh.coverage'), `${Math.round(report.coverage * 100)}%`, 'coverage'],
                    [t('wireMesh.skew'), t('wireMesh.skewValue', { typical: report.typicalSkew.toFixed(0), worst: report.worstSkew.toFixed(0) }), 'skew'],
                  ]} />
                  {report.over40 ? <Warn id="skewWarn">{t('wireMesh.over40', { n: String(report.over40) })}</Warn>
                    : report.over25 ? <Note id="skewWarn">{t('wireMesh.over25', { n: String(report.over25) })}</Note> : null}
                </>
              ) : <Warn error id="error">{t(`wireMesh.error.${'error' in result ? result.error : 'noSurface'}`)}</Warn>}
            </EditorSection>
            <EditorSection id="wm.drawing" title={t('wireMesh.sec.drawing')} summary={s.pattern?.name || t('wireMesh.none')} defaultClosed help={t('wireMesh.patternHint')}>
              {s.pattern ? (
                <>
                  <div class="fedit-fld" data-path="drawing">
                    <span class="fedit-fld-label">{t('wireMesh.file')}</span>
                    <span class="fedit-ctl fedit-actions wm-file"><span class="wm-name" title={s.pattern.name}>{s.pattern.name}</span>
                      <Button kind="ghost" act="unload" onClick={() => change({ pattern: null })}>{t('wireMesh.patternClear')}</Button></span>
                  </div>
                  <Num name="scale" label={t('wireMesh.patternScale')} unit="%" value={+(s.pattern.scale * 100).toFixed(1)} set={(v) => moved({ scale: Math.max(1, v) / 100 })} />
                  <Num name="across" label={t('wireMesh.patternX')} unit="mm" value={s.pattern.x} set={(x) => moved({ x })} />
                  <Num name="up" label={t('wireMesh.patternY')} unit="mm" value={s.pattern.y} set={(y) => moved({ y })} />
                  {drawing?.error ? <Warn error id="patternError">{t(`wireMesh.patternError.${drawing.error}`)}</Warn> : null}
                  {wrapped && wrapped.outside > 0 ? <Note id="outside">{t('wireMesh.outside', { n: String(Math.max(1, Math.round(wrapped.outside * 100))) })}</Note> : null}
                  {s.pattern.text.length > PATTERN_KEPT ? <Note id="notKept">{t('wireMesh.patternNotKept')}</Note> : null}
                </>
              ) : <Button block act="load" onClick={loadPattern}>{t('wireMesh.patternLoad')}</Button>}
            </EditorSection>
            <EditorSection id="wm.blank" title={t('wireMesh.blank')} help={t('wireMesh.help.blank')}>
              <ButtonRow>
                <Button act="svg" disabled={!net} title={noNet} onClick={() => net && host.save(`${stem}-mesh-blank.svg`, blankSvg(net, { caption: caption(), pattern: flat }), 'image/svg+xml')}>SVG</Button>
                <Button act="dxf" disabled={!net} title={noNet} onClick={() => net && host.save(`${stem}-mesh-blank.dxf`, blankDxf(net, flat), 'application/dxf')}>DXF</Button>
              </ButtonRow>
            </EditorSection>
            <EditorSection id="wm.former" title={t('wireMesh.formerTitle')} summary={t('wireMesh.sum.former', { wall: String(s.wall), bed: s.bed.join(' × ') })} defaultClosed help={t('wireMesh.help.former')}>
              <Num name="wall" label={t('wireMesh.wall')} unit="mm" value={s.wall} set={(wall) => change({ wall: Math.max(0.4, wall) })} />
              <Num name="hole" label={t('wireMesh.hole')} unit="mm" value={s.hole} set={(hole) => change({ hole: Math.max(0, hole) })} />
              {([0, 1, 2] as const).map((i) => <Num key={i} name={`bed${i}`} label={t(`wireMesh.bed${i}`)} unit="mm" value={s.bed[i]} set={(v) => change({ bed: s.bed.map((x, n) => (n === i ? Math.max(20, v) : x)) as V3 })} />)}
              <Button kind="primary" block act="former" disabled={!net || busy} title={noNet} onClick={exportFormer}>{busy ? t('wireMesh.making') : t('wireMesh.former')}</Button>
              {pieces ? <Note id="pieces">{t(pieces.every((p) => p.fits) ? 'wireMesh.pieces' : 'wireMesh.piecesBig', { n: String(pieces.length) })}</Note> : null}
            </EditorSection>
          </>
        )}
    </PanelCard>
  );
}
