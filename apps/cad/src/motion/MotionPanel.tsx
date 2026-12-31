// The Motion list in the left panel: a slider per drivable mate, the clearance, Find limits with what it found, what the pose on screen touches, Reset.
// The studies and the clip export live in the timeline along the bottom of the viewport (MotionTimeline). A view of the motion store.
import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Button, ButtonRow, EditorSection, Note, numberAttrs } from '@kit/ui';
import { poseProblem, rangeOf } from '@kit/motion';
import { t } from '../i18n';
import { NumberBox } from './NumberBox';
import { PhysicsSection } from './PhysicsSection';
import type { PluginJointEntry } from '../pluginMotion';
import type { MotionStore } from './store';
import { useSig } from './useStore';

const fmt = (x: number, d = 4): string => String(+x.toPrecision(d));
export const problemText = (code: string): string => (code === 'noKernel' ? t('motion.noKernel') : poseProblem(code));

export interface MotionPanelProps {
  store: MotionStore;
  pluginJoints?: readonly PluginJointEntry[];
  pluginJointValues?: Readonly<Record<string, number>>;
  onPluginJointChange?(id: string, value: number): void;
  onPluginJointReset?(): void;
}

export function MotionPanel({ store, pluginJoints, pluginJointValues, onPluginJointChange, onPluginJointReset }: MotionPanelProps): JSX.Element {
  useEffect(() => store.use(), [store]);
  const [rangeNote, setRangeNote] = useState<string | null>(null);
  const [poseNote, setPoseNote] = useState<string | null>(null);
  /** Apply a typed Min or Max; a refused one puts the box back to the range as it is and says why. */
  const setRangeIn = (input: HTMLInputElement, mate: string, key: 'min' | 'max'): void => {
    const ok = store.setRange(mate, { [key]: parseFloat(input.value) });
    setRangeNote(ok ? null : t('motion.rangeOrder'));
    if (!ok) { const dr = store.drivers.value?.find((x) => x.mate === mate); if (dr) input.value = String(rangeOf(dr, store.motion.value.drivers)[key]); }
  };
  const s = useSig(() => ({
    drivers: store.drivers.value, values: store.values.value, reported: store.reported.value, motion: store.motion.value, found: store.found.value, finding: store.finding.value, clearance: store.clearance.value,
    problem: store.problem.value, stuck: store.stuck.value, contact: store.contact.value, posed: store.pose.value !== null, stretched: [...(store.pose.value?.values() ?? [])].some((m) => !!m.n),
    poses: store.namedPoses(), contactSets: store.contactSets(), parts: store.parts(), stopOnContact: store.stopOnContact.value, activeContact: store.activeContact.value,
    trailPicking: store.trailPicking.value, trail: store.trailTarget.value !== null, trailShown: store.trailShown.value,
  }));
  const say = (sw: Parameters<MotionStore['stopWords']>[0], unit: string): string => { const d = store.stopWords(sw, unit); return t(d.key, d.params); };
  const badge = s.activeContact ?? (s.contact ? { bodyA: s.contact.a, bodyB: s.contact.b } : null);
  const nDrivers = s.drivers?.length ?? 0;
  return (
    <div class="asm-sec fedit motion-panel">
      <EditorSection id="motion.drive" title={t('motion.title')} help={`${t('motion.note')} ${t('motion.timelineHint')}`} summary={nDrivers ? t('motion.driversSummary', { n: nDrivers }) : undefined}>
        <div aria-label={t('motion.title')} class="motion-drive">
        {s.drivers === null ? <Note>{t('motion.loading')}</Note>
          : !s.drivers.length ? <Note>{t('motion.none')}</Note>
          : (
            <>
              <label class="fedit-fld" title={t('motion.clearanceTip')}><span class="fedit-fld-label">{t('motion.clearanceShort')}</span>
                <span class="fedit-num"><input {...numberAttrs('positive')} type="number" min="0" step="any" value={s.clearance} aria-label={t('motion.clearance')} onChange={(ev) => store.setClearance(parseFloat((ev.target as HTMLInputElement).value))} /><span class="fedit-unit">mm</span></span></label>
              {s.drivers.map((d) => {
                const r = rangeOf(d, s.motion.drivers);
                const v = s.values[d.mate] ?? s.reported[d.mate] ?? d.value;
                const u = d.unit === 'deg' ? '°' : ' mm';
                const f = s.found[d.mate];
                const fo = store.followerOf(d.mate);
                // a joint a gear, rack and pinion or screw mate moves: its value is the leader's times the ratio, so its slider only shows it
                if (fo) {
                  const fv = Math.round(fo.value * 100) / 100;
                  return (
                    <div class="motion-driver follower" key={d.mate} data-driver={d.mate} data-follower={fo.leaderMate}>
                      <div class="motion-driver-head"><span class="mtl-num motion-driver-name">{store.label(d.mate)}</span><span class="motion-driver-val">{fv.toFixed(d.kind === 'angle' ? 1 : 2)}{u}</span></div>
                      <input type="range" disabled min={Math.min(r.min, fv)} max={Math.max(r.max, fv)} step="any" value={fv} aria-label={store.label(d.mate)} />
                      <div class="fedit-note" role="status">{t(fo.offset ? 'motion.followsOffset' : 'motion.follows', { leader: fo.leader, ratio: +fo.ratio.toFixed(4), offset: +fo.offset.toFixed(4) })}</div>
                    </div>
                  );
                }
                return (
                  <div class="motion-driver" key={d.mate} data-driver={d.mate}>
                    <div class="motion-driver-head"><span class="mtl-num motion-driver-name">{store.label(d.mate)}</span></div>
                    <div class="asm-slider">
                      <input type="range" min={r.min} max={r.max} step={d.kind === 'angle' ? 1 : 0.5} value={v} aria-label={store.label(d.mate)} onPointerDown={() => store.beginEdit()} onPointerUp={() => store.endEdit()} onPointerCancel={() => store.endEdit()} onInput={(ev) => store.setValue(d.mate, parseFloat((ev.target as HTMLInputElement).value))} />
                      <span class="fedit-num motion-value"><NumberBox store={store} value={v} label={t('motion.value')} onValue={(x) => store.setValue(d.mate, x)} /><span class="fedit-unit">{u.trim()}</span></span>
                    </div>
                    <div class="motion-range">
                      <label class="motion-range-f"><span class="fedit-fld-label">{t('motion.min')}</span><input {...numberAttrs('signed')} type="number" step="any" value={+r.min.toFixed(3)} aria-label={t('motion.min')} onChange={(ev) => setRangeIn(ev.currentTarget as HTMLInputElement, d.mate, 'min')} onKeyDown={(ev) => { if (ev.key === 'Enter') setRangeIn(ev.currentTarget as HTMLInputElement, d.mate, 'min'); }} /></label>
                      <label class="motion-range-f"><span class="fedit-fld-label">{t('motion.max')}</span><input {...numberAttrs('signed')} type="number" step="any" value={+r.max.toFixed(3)} aria-label={t('motion.max')} onChange={(ev) => setRangeIn(ev.currentTarget as HTMLInputElement, d.mate, 'max')} onKeyDown={(ev) => { if (ev.key === 'Enter') setRangeIn(ev.currentTarget as HTMLInputElement, d.mate, 'max'); }} /></label>
                    </div>
                    {rangeNote ? <div class="thread-hint warn fedit-warn" role="alert" data-testid="range-note">{rangeNote}</div> : null}
                    <ButtonRow>
                      <Button act="find" disabled={s.finding !== null} title={t('motion.findTip')} onClick={() => void store.findLimits(d.mate)}>{s.finding === d.mate ? t('motion.finding') : t('motion.find')}</Button>
                      <Button act="use-range" disabled={!f?.min || !f.max || !(f.min.reached < f.max.reached)} onClick={() => store.useAsRange(d.mate)} title={t(f?.min && f.max && !(f.min.reached < f.max.reached) ? 'motion.noRange' : 'motion.useRangeTip')}>{t('motion.useRange')}</Button>
                      <Button act="to-limits" onClick={() => void store.copyToLimits(d.mate).then((why) => { store.problem.value = why ? 'limitsFailed' : null; })} title={t('motion.toLimitsTip')}>{t('motion.toLimits')}</Button>
                    </ButtonRow>
                    {f ? (
                      <div class="fedit-note motion-found" role="status" data-found={d.mate}>
                        {f.min ? <div><b>{t('motion.min')} {fmt(f.min.reached)}{u}</b>: {say(f.min, u)} {f.min.stop.reason === 'contact' ? <Button kind="ghost" onClick={() => store.show([f.min!.stop.a ?? '', f.min!.stop.b ?? ''])}>{t('motion.show')}</Button> : null}</div> : null}
                        {f.max ? <div><b>{t('motion.max')} {fmt(f.max.reached)}{u}</b>: {say(f.max, u)} {f.max.stop.reason === 'contact' ? <Button kind="ghost" onClick={() => store.show([f.max!.stop.a ?? '', f.max!.stop.b ?? ''])}>{t('motion.show')}</Button> : null}</div> : null}
                        {[f.min, f.max].some((x) => x?.startContacts.length) ? <div>{t('motion.startContacts')}</div> : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </>
          )}
        {s.stretched ? <div class="fedit-note" data-stretched>{t('motion.stretched')}</div> : null}
        {s.problem ? <div class="fedit-warn" role="alert">{s.problem === 'limitsFailed' ? t('motion.limitsFailed') : problemText(s.problem)}{s.stuck && s.problem !== 'limitsFailed' ? ' ' + t(s.stuck.by ? 'motion.stuckBy' : 'motion.stuck', { mate: s.stuck.by ? store.nameOf(s.stuck.by) : '', value: +s.stuck.value.toFixed(2), name: store.label(s.stuck.mate) }) : ''}</div> : null}
        {s.contact ? (
          <div class="fedit-warn" role="alert" data-contact>
            {t(s.contact.kind === 'near' ? 'motion.touch.near' : 'motion.touch.contact', { a: store.nameOf(s.contact.a), b: store.nameOf(s.contact.b), gap: +s.contact.distance.toFixed(3) })}{' '}
            <button type="button" class="btn ghost" onClick={() => store.show([s.contact!.a, s.contact!.b])}>{t('motion.show')}</button>
          </div>
        ) : null}
        <div class="fedit-actions" data-testid="trail-bar">
          <button type="button" class={'btn' + (s.trailPicking ? ' on' : '')} data-testid="trail-pick" aria-pressed={s.trailPicking} title={t('motion.trail.tip')} onClick={() => store.startTrail()}>{s.trailPicking ? t('motion.trail.picking') : t('motion.trail')}</button>
          {s.trail ? <button type="button" class="btn" data-testid="trail-toggle" aria-pressed={s.trailShown} onClick={() => { store.trailShown.value = !store.trailShown.value; }}>{s.trailShown ? t('motion.trail.hide') : t('motion.trail.show')}</button> : null}
          {s.trail ? <button type="button" class="btn ghost" data-testid="trail-clear" onClick={() => store.clearTrail()}>{t('motion.trail.clear')}</button> : null}
          <Button kind="ghost" act="reset" disabled={!s.posed && !Object.keys(s.values).length} onClick={() => store.reset()}>{t('motion.reset')}</Button>
        </div>
        {s.posed ? <Note id="posed">{t('motion.banner')}</Note> : null}
        </div>
      </EditorSection>
      <EditorSection id="motion.poses" title={t('motion.poses.title')} help={t('motion.poses.note')} summary={s.poses.length ? String(s.poses.length) : undefined}>
        <div data-testid="poses-card" aria-label={t('motion.poses.title')}>
        <ButtonRow>
          <button type="button" class="btn" data-testid="save-pose" disabled={!Object.keys(s.values).length} title={Object.keys(s.values).length ? undefined : t('motion.poses.needValues')} onClick={() => { setPoseNote(null); store.savePose(); }}>{t('motion.poses.save')}</button>
        </ButtonRow>
        {s.poses.length === 0 ? <Note>{t('motion.poses.empty')}</Note> : null}
        {s.poses.map((p) => (
          <div class="asm-row" key={p.id} data-pose={p.id} data-testid={`pose-${p.id}`}>
            <input type="text" class="row-name" value={p.name} aria-label={t('motion.poses.rename', { name: p.name })} onChange={(ev) => store.renamePose(p.id, (ev.target as HTMLInputElement).value)} />
            <span class="asm-acts">
              <button type="button" class="btn" data-testid={`go-pose-${p.id}`} title={t('motion.poses.goTip')} onClick={() => { void store.goToPose(p.id).then((missing) => setPoseNote(missing && missing.length ? t('motion.poses.missing', { n: missing.length }) : null)); }}>{t('motion.poses.go')}</button>
              <button type="button" class="row-act on del" title={t('motion.poses.remove')} aria-label={t('motion.poses.removeNamed', { name: p.name })} data-testid={`remove-pose-${p.id}`} onClick={() => store.removePose(p.id)}>&times;</button>
            </span>
          </div>
        ))}
        {poseNote ? <div class="fedit-note" role="status" data-testid="pose-note">{poseNote}</div> : null}
        </div>
      </EditorSection>
      <EditorSection id="motion.contacts" title={t('motion.contactSets.title')} help={t('motion.contactSets.help')} summary={s.contactSets.length ? String(s.contactSets.length) : undefined}>
      <div aria-label={t('motion.contactSets.title')} data-testid="contact-sets-card" data-contact-sets>
        <label class="fedit-fld bool">
          <input type="checkbox" checked={s.stopOnContact} aria-label={t('motion.contactSets.stopOnContact')} data-testid="stop-on-contact" onChange={(ev) => store.setStopOnContact((ev.target as HTMLInputElement).checked)} />
          <span class="fedit-fld-label">{t('motion.contactSets.stopOnContact')}</span>
        </label>
        <ButtonRow>
          <button type="button" class="btn" data-testid="add-contact-set" onClick={() => store.addContactSet()}>{t('motion.contactSets.add')}</button>
        </ButtonRow>
        {s.contactSets.length === 0 ? <Note>{t('motion.contactSets.empty')}</Note> : null}
        {s.contactSets.map((cs) => (
          <div class="motion-driver" key={cs.id} data-contact-set={cs.id} data-testid={`contact-set-${cs.id}`}>
            <div class="asm-row">
              <label class="asm-chk">
                <input type="checkbox" checked={cs.enabled} aria-label={t('motion.contactSets.enable', { name: cs.name })} data-testid={`contact-set-enabled-${cs.id}`} onChange={(ev) => store.setContactSetEnabled(cs.id, (ev.target as HTMLInputElement).checked)} />{' '}
                <span class="row-name">{cs.name}</span>
              </label>
              <span class="asm-acts">
                <button type="button" class="row-act on del" title={t('motion.contactSets.remove')} aria-label={t('motion.contactSets.removeSet', { name: cs.name })} data-testid={`remove-contact-set-${cs.id}`} onClick={() => store.removeContactSet(cs.id)}>×</button>
              </span>
            </div>
            <div class="asm-members" role="group" aria-label={t('motion.contactSets.members')}>
              {s.parts.map((partId) => {
                const partName = store.nameOf(partId);
                const active = cs.memberIds.includes(partId);
                return (
                  <label class="asm-chk" key={partId} data-member={partId}>
                    <input type="checkbox" checked={active} aria-label={partName} data-testid={`contact-set-member-${cs.id}-${partId}`} onChange={() => store.toggleContactSetMember(cs.id, partId)} />{' '}
                    {partName}
                  </label>
                );
              })}
            </div>
          </div>
        ))}
        {badge ? (
          <div class="fedit-note" role="status" data-testid="active-contact-badge" data-contact-badge>
            {t('motion.contactSets.badge', { a: store.nameOf(badge.bodyA), b: store.nameOf(badge.bodyB) })}
          </div>
        ) : null}
      </div>
      </EditorSection>
      <PhysicsSection store={store} />
      {pluginJoints && pluginJoints.length > 0 ? (
        <EditorSection id="motion.plugin" title={t('motion.plugin.title')}>
        <div aria-label={t('motion.plugin.title')} data-testid="plugin-joints-card">
          {pluginJoints.map((entry) => {
            const { joint } = entry;
            const v = pluginJointValues?.[entry.id] ?? 0;
            const u = joint.kind === 'revolute' ? '°' : ' mm';
            return (
              <div class="motion-driver" key={entry.id} data-plugin-joint={entry.id}>
                <div class="motion-driver-head"><span class="motion-driver-name">{entry.group} · {joint.name}</span><span class="motion-driver-val">{fmt(v)}{u}</span></div>
                <div class="asm-slider">
                  <input type="range" min={joint.min} max={joint.max} step={joint.kind === 'revolute' ? 1 : 0.5} value={v} aria-label={`${entry.group} ${joint.name}`} onInput={(ev) => onPluginJointChange?.(entry.id, parseFloat((ev.target as HTMLInputElement).value))} />
                  <span class="fedit-num motion-value"><NumberBox value={v} label={t('motion.value')} onValue={(x) => onPluginJointChange?.(entry.id, x)} /></span>
                </div>
              </div>
            );
          })}
          <ButtonRow>
            <Button kind="ghost" disabled={!Object.values(pluginJointValues ?? {}).some((v) => Math.abs(v) > 1e-9)} onClick={() => onPluginJointReset?.()}>{t('motion.plugin.reset')}</Button>
          </ButtonRow>
        </div>
        </EditorSection>
      ) : null}
    </div>
  );
}
