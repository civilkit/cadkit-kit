// Evaluate > Wire mesh: how square mesh sits on a body, what it takes, and the files to make it (the flat blank, a printable former).
import type { JSX } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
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
import { frontOf, MATERIALS, PATTERN_KEPT, readSettings, SIDES, type Material, type MeshSettings, type Side } from './settings';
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

const metres = (mm: number) => `${(mm / 1000).toFixed(mm < 10000 ? 2 : 1)} m`;
const mass = (g: number) => (g < 1000 ? `${g.toFixed(g < 10 ? 1 : 0)} g` : `${(g / 1000).toFixed(2)} kg`);

function Num(p: { id: string; label: string; value: number; unit: string; step?: number; set(v: number): void }): JSX.Element {
  return (
    <label class="fedit-fld"><span class="fedit-fld-label">{p.label}</span>
      <span class="wm-num"><input type="number" data-wm={p.id} step={p.step ?? 'any'} value={p.value}
        onChange={(e) => { const v = Number((e.currentTarget as HTMLInputElement).value); if (Number.isFinite(v)) p.set(v); }} /><small>{p.unit}</small></span></label>
  );
}

export function WireMeshPanel({ host }: { host: MeshHost }): JSX.Element {
  const bodies = useMemo(() => host.bodies(), [host.key()]);
  const [s, setS] = useState<MeshSettings>(() => {
    const first = bodies[0];
    const pts: V3[] = [];
    if (first) for (let i = 0; i < first.positions.length; i += 3) pts.push([first.positions[i]!, first.positions[i + 1]!, first.positions[i + 2]!]);
    const bb = first ? bounds(pts) : null;
    return readSettings(host.load(), { body: first?.name ?? '', view: host.view().toViewer, diag: bb ? len(sub(bb.max, bb.min)) : 100 });
  });
  const [picking, setPicking] = useState(false);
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

  const pick = () => {
    if (picking) { host.pick(null); setPicking(false); return; }
    setPicking(true);
    host.pick((point) => { if (!point) return; host.pick(null); setPicking(false); change({ start: point }); });
  };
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

  return (
    <section class="wm fedit" data-testid="wire-mesh" aria-label={t('wireMesh.title')}>
      <div class="fedit-head"><span class="fedit-title">{t('wireMesh.title')}</span><button type="button" class="fedit-cancel" data-wm="close" aria-label={t('wireMesh.close')} title={t('wireMesh.close')} onClick={() => host.close()}>✕</button></div>
      <div class="wm-sec wm-row" role="tablist">
        {(['drape', 'frame', 'panels'] as const).map((m) => <button type="button" key={m} role="tab" data-wm={`mode-${m}`} aria-selected={s.mode === m} aria-pressed={s.mode === m} onClick={() => change({ mode: m })}>{t(`wireMesh.mode.${m}`)}</button>)}
      </div>
      <div class="wm-sec fedit-sec-fields">
        <label class="fedit-fld"><span class="fedit-fld-label">{t('wireMesh.body')}</span>
          <select data-wm="body" value={body?.name ?? ''} onChange={(e) => change({ body: (e.currentTarget as HTMLSelectElement).value, start: null })}>{bodies.map((b) => <option key={b.name} value={b.name}>{b.name}</option>)}</select></label>
        {s.mode === 'drape' ? <Num id="cell" label={t('wireMesh.cell')} unit="mm" value={s.cell} set={(cell) => change({ cell })} /> : null}
        {s.mode !== 'panels' ? <Num id="wire" label={t('wireMesh.wire')} unit="mm" value={s.wire} set={(wire) => change({ wire })} /> : null}
        {s.mode !== 'panels' ? <label class="fedit-fld"><span class="fedit-fld-label">{t('wireMesh.material')}</span>
          <select data-wm="material" value={s.material} onChange={(e) => change({ material: (e.currentTarget as HTMLSelectElement).value as Material })}>{Object.keys(MATERIALS).map((m) => <option key={m} value={m}>{t(`wireMesh.material.${m}`)}</option>)}</select></label> : null}
        {s.mode === 'drape' || s.framePattern === 'grid' ? (
          <>
        <label class="fedit-fld"><span class="fedit-fld-label">{t('wireMesh.side')}</span>
          <select data-wm="side" value={s.side} onChange={(e) => { const side = (e.currentTarget as HTMLSelectElement).value as Side; change({ side, start: null, ...(side === 'view' ? { view: host.view().toViewer } : {}) }); }}>{SIDES.map((k) => <option key={k} value={k}>{k === 'view' ? t('wireMesh.side.view') : k.toUpperCase()}</option>)}</select></label>
        {s.side === 'view' ? <button type="button" data-wm="reaim" onClick={() => change({ view: host.view().toViewer, start: null })}>{t('wireMesh.reaim')}</button> : null}
        <Num id="angle" label={t('wireMesh.angle')} unit="°" step={5} value={s.angle} set={(angle) => change({ angle })} />
        <div class="wm-row"><button type="button" data-wm="pick" aria-pressed={picking} onClick={pick}>{picking ? t('wireMesh.picking') : t('wireMesh.pick')}</button>
          <button type="button" data-wm="middle" disabled={!s.start} onClick={() => change({ start: null })}>{t('wireMesh.middle')}</button></div>
          </>
        ) : null}
      </div>
      {s.mode === 'panels' ? <PanelsSection host={host} surface={surface} s={s} change={change} stem={(body?.name || 'part').replace(/[^\w.-]+/g, '-')} /> : s.mode === 'frame' ? <FrameSection host={host} surface={surface} s={s} change={change} stem={(body?.name || 'part').replace(/[^\w.-]+/g, '-')} /> : (
      <>
      {report ? (
        <div class="wm-sec">
          <dl class="wm-facts">
            <dt>{t('wireMesh.wires')}</dt><dd data-wm="wires">{report.wires}</dd>
            <dt>{t('wireMesh.length')}</dt><dd data-wm="length">{metres(report.length)}</dd>
            <dt>{t('wireMesh.weight')}</dt><dd data-wm="weight">{mass(report.weight)}</dd>
            <dt>{t('wireMesh.coverage')}</dt><dd data-wm="coverage">{Math.round(report.coverage * 100)}%</dd>
            <dt>{t('wireMesh.skew')}</dt><dd data-wm="skew">{t('wireMesh.skewValue', { typical: report.typicalSkew.toFixed(0), worst: report.worstSkew.toFixed(0) })}</dd>
          </dl>
          {report.over40 ? <div class="fedit-warn" role="alert" data-wm="warning">{t('wireMesh.over40', { n: String(report.over40) })}</div>
            : report.over25 ? <div class="fedit-note" data-wm="warning">{t('wireMesh.over25', { n: String(report.over25) })}</div> : null}
          <small class="fedit-note">{t('wireMesh.legend')}</small>
          <small class="fedit-note" data-wm="honest">{t('wireMesh.honest')}</small>
        </div>
      ) : <div class="wm-sec fedit-warn" role="alert" data-wm="error">{t(`wireMesh.error.${'error' in result ? result.error : 'noSurface'}`)}</div>}
      <div class="wm-sec fedit-sec-fields">
        <strong>{t('wireMesh.pattern')}</strong>
        <div class="wm-row">
          <button type="button" data-wm="load" onClick={loadPattern}>{t('wireMesh.patternLoad')}</button>
          {s.pattern ? <button type="button" data-wm="unload" onClick={() => change({ pattern: null })}>{t('wireMesh.patternClear')}</button> : null}
        </div>
        {s.pattern ? (
          <>
            <small class="fedit-note">{s.pattern.name}</small>
            <Num id="scale" label={t('wireMesh.patternScale')} unit="%" step={10} value={+(s.pattern.scale * 100).toFixed(1)} set={(v) => moved({ scale: Math.max(1, v) / 100 })} />
            <Num id="across" label={t('wireMesh.patternX')} unit="mm" value={s.pattern.x} set={(x) => moved({ x })} />
            <Num id="up" label={t('wireMesh.patternY')} unit="mm" value={s.pattern.y} set={(y) => moved({ y })} />
            {drawing?.error ? <div class="fedit-warn" role="alert" data-wm="patternError">{t(`wireMesh.patternError.${drawing.error}`)}</div> : null}
            {wrapped && wrapped.outside > 0 ? <div class="fedit-note" data-wm="outside">{t('wireMesh.outside', { n: String(Math.max(1, Math.round(wrapped.outside * 100))) })}</div> : null}
            {s.pattern.text.length > PATTERN_KEPT ? <small class="fedit-note">{t('wireMesh.patternNotKept')}</small> : null}
          </>
        ) : <small class="fedit-note">{t('wireMesh.patternHint')}</small>}
      </div>
      <div class="wm-sec fedit-sec-fields">
        <strong>{t('wireMesh.blank')}</strong>
        <div class="wm-row">
          <button type="button" data-wm="svg" disabled={!net} onClick={() => net && host.save(`${stem}-mesh-blank.svg`, blankSvg(net, { caption: caption(), pattern: flat }), 'image/svg+xml')}>SVG</button>
          <button type="button" data-wm="dxf" disabled={!net} onClick={() => net && host.save(`${stem}-mesh-blank.dxf`, blankDxf(net, flat), 'application/dxf')}>DXF</button>
        </div>
        <strong>{t('wireMesh.formerTitle')}</strong>
        <Num id="wall" label={t('wireMesh.wall')} unit="mm" value={s.wall} set={(wall) => change({ wall: Math.max(0.4, wall) })} />
        <Num id="hole" label={t('wireMesh.hole')} unit="mm" value={s.hole} set={(hole) => change({ hole: Math.max(0, hole) })} />
        {([0, 1, 2] as const).map((i) => <Num key={i} id={`bed${i}`} label={t(`wireMesh.bed${i}`)} unit="mm" value={s.bed[i]} set={(v) => change({ bed: s.bed.map((x, n) => (n === i ? Math.max(20, v) : x)) as V3 })} />)}
        <button type="button" data-wm="former" disabled={!net || busy} onClick={exportFormer}>{busy ? t('wireMesh.making') : t('wireMesh.former')}</button>
        {pieces ? <div class="fedit-note" data-wm="pieces">{t(pieces.every((p) => p.fits) ? 'wireMesh.pieces' : 'wireMesh.piecesBig', { n: String(pieces.length) })}</div> : null}
      </div>
      </>
      )}
    </section>
  );
}
