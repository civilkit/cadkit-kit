// The grid a phone's category button opens above the bottom bar: every tool of the category as a big labelled button, three to a row; a section title above each
// group when the category has several. A greyed tool says why when pressed. Picking a tool runs it and closes the grid; so does a tap on the canvas.
import type { JSX } from 'preact';
import { useEffect } from 'preact/hooks';
import { Icon, type Command } from '@kit/ui';
import { t } from './i18n';
import { categoryGrids, type PhoneCategory } from './phoneTools';

export function ToolGrid(p: { category: PhoneCategory; commands: Command[]; onDone(): void; notify?(text: string): void }): JSX.Element {
  const byId = new Map(p.commands.map((c) => [c.id, c]));
  const grids = categoryGrids(p.category, new Set(byId.keys()));
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') p.onDone(); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });
  return (
    <>
      <div class="tool-scrim" data-testid="tool-scrim" onPointerDown={p.onDone} />
      <div class="tool-grid" role="region" aria-label={t('rail.' + p.category.id, undefined, p.category.id)} data-testid="tool-grid" data-category={p.category.id}>
        {grids.map((g) => (
          <section key={g.section}>
            {grids.length > 1 || p.category.id !== g.section ? <h3 class="tg-title">{t('rail.' + g.section, undefined, g.section)}</h3> : <h3 class="tg-title">{t('rail.' + p.category.id, undefined, p.category.id)}</h3>}
            <div class="tg-cells">
              {g.ids.map((id) => {
                const c = byId.get(id)!;
                const on = c.enabled ? c.enabled() : true;
                return (
                  <button key={id} type="button" class={'tg-cell' + (on ? '' : ' off') + (c.pressed?.() ? ' pressed' : '')} data-cmd={id} aria-disabled={on ? undefined : true} title={on ? c.tip : c.why?.()}
                    onClick={() => { if (on) { p.onDone(); c.run(); } else { const why = c.why?.(); if (why) p.notify?.(why); } }}>
                    <Icon name={c.icon ?? c.id} size={26} />
                    <span>{t('rb.' + id, undefined, c.label)}</span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
