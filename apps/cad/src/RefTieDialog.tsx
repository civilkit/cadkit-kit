import { useEffect, useState } from 'preact/hooks';
import { t } from './i18n';
import { featureLabel } from './featureLabels';
import { tieOffer } from './refTieOffer';
import { tieOps } from './refTies';
import type { Controller } from './controller';
import './refTie.css';

type Offer = NonNullable<typeof tieOffer.value>;

/** "Which one is it now?": a redrawn sketch left a later feature with a match the kernel will not take by itself. Each
 *  choice previews the part; Use applies the redraw and the choices as one undo step, Cancel leaves the part as it was. */
export function RefTieDialog(p: { controller: Pick<Controller, 'preview' | 'cancelPreview' | 'edit'> }) {
  const offer = tieOffer.value;
  return offer ? <Chooser key={JSON.stringify(offer.ties)} offer={offer} controller={p.controller} /> : null;
}

function Chooser({ offer, controller }: { offer: Offer; controller: Parameters<typeof RefTieDialog>[0]['controller'] }) {
  const [picks, setPicks] = useState<number[]>(() => offer.ties.map(() => 0));
  const ops = () => [...offer.ops, ...tieOps(offer.candidate, offer.ties, picks)];
  const cancel = (): void => { tieOffer.value = null; void controller.cancelPreview(); };
  const use = async (): Promise<void> => {
    const chosen = ops();
    tieOffer.value = null;
    await controller.cancelPreview();
    await controller.edit(chosen);
  };
  useEffect(() => { void controller.preview(ops()); }, [picks]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') cancel(); };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
  const name = (id: string): string => {
    const f = offer.candidate.features.find((x) => x.id === id);
    return featureLabel(offer.candidate as never, f as never) || id;
  };
  return (
    <div class="ref-tie">
      <div class="dlg ref-tie-dlg" role="dialog" aria-label={t('refTie.title')} data-testid="ref-tie-dialog">
        <div class="dlg-head"><b>{t('refTie.title')}</b></div>
        <div class="set-body">
          <div class="tb-note">{t('refTie.text')}</div>
          {offer.ties.map((tie, i) => (
            <div class="set-row" key={i}><span>{name(tie.feature)}</span>
              <span>
                {tie.options.map((o, j) => (
                  <label key={j} title={o.text}>
                    <input type="radio" name={`ref-tie-${i}`} checked={picks[i] === j} data-testid={`ref-tie-${i}-${j}`}
                      onClick={() => setPicks(picks.map((x, k) => (k === i ? j : x)))} /> {t('refTie.option', { n: String(j + 1) })}
                  </label>
                ))}
              </span>
            </div>
          ))}
        </div>
        <div class="dlg-foot">
          <button class="rb-btn" data-testid="ref-tie-cancel" onClick={cancel}>{t('ui.cancel')}</button>
          <button class="rb-btn tb-ok" data-testid="ref-tie-ok" onClick={() => void use()}>{t('refTie.use')}</button>
        </div>
      </div>
    </div>
  );
}
