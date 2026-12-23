/**
 * Tabs (the ARIA tabs pattern), as in Windows' own dialogs: the tab list is one Tab stop, Left
 * and Right Arrow, or Up and Down (Home, End) move along it and show that tab's page at once, and Control+Tab
 * and Control+Shift+Tab go to the next and previous tab from anywhere in `scope`.
 * Returns a function that shows a tab by index (and moves focus to it when asked).
 */
export function makeTabs(list: HTMLElement, scope: HTMLElement): (index: number, focus?: boolean) => void {
  const tabs = [...list.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const panels = tabs.map((t) => document.getElementById(t.getAttribute('aria-controls') ?? '')!);
  const show = (index: number, focus = false) => {
    tabs.forEach((t, i) => {
      const on = i === index;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      panels[i]!.hidden = !on;
    });
    if (focus) tabs[index]!.focus();
  };
  const current = () => Math.max(0, tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true'));
  tabs.forEach((t, i) => t.addEventListener('click', () => show(i, true)));
  list.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const i = current();
    const next =
      e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i + 1) % tabs.length
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (i - 1 + tabs.length) % tabs.length
      : e.key === 'Home' ? 0
      : e.key === 'End' ? tabs.length - 1
      : undefined;
    if (next === undefined) return;
    e.preventDefault();
    show(next, true);
  });
  scope.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || !e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault();
    show((current() + (e.shiftKey ? -1 : 1) + tabs.length) % tabs.length, true);
  });
  return show;
}
