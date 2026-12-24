// Arrow keys in a role="toolbar" (the selection bar over the viewport): Left / Right move the focus to the previous / next
// enabled button, Home / End to the first / last, as in any desktop toolbar. A key pressed inside a popup of the toolbar
// (the selection filter's checkboxes) is left alone.
export function toolbarArrows(e: KeyboardEvent): void {
  const bar = e.currentTarget as HTMLElement | null;
  const from = e.target as HTMLElement | null;
  if (!bar || !from || from.tagName !== 'BUTTON' || from.closest('[role="group"], [role="menu"], [role="dialog"]')) return;
  const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
  if (!step && e.key !== 'Home' && e.key !== 'End') return;
  const all = [...bar.querySelectorAll<HTMLButtonElement>('button')].filter((b) => !b.disabled && !b.closest('[role="group"], [role="menu"], [role="dialog"]'));
  const i = all.indexOf(from as HTMLButtonElement);
  if (i < 0 || !all.length) return;
  const next = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : (i + step + all.length) % all.length;
  e.preventDefault();
  e.stopPropagation();
  all[next].focus();
}
