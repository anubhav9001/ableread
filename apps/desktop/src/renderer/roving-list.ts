/**
 * A list of choices (books, categories) that is one Tab stop: Tab goes to the list and on past
 * it, and Up and Down Arrow, Home, End, Page Up and Page Down move between the choices, as in
 * the reading controls toolbar. A page of 20 books was 20 Tab stops before the next control.
 * Entries added later (More results) join the list; focus put on an entry by the app (after
 * More results) makes it the list's Tab stop.
 */
export function makeRovingList(list: HTMLElement, selector = 'button.catalog-entry'): void {
  const items = () => [...list.querySelectorAll<HTMLButtonElement>(selector)].filter((b) => !b.disabled);
  let current: HTMLButtonElement | undefined;
  const choose = (button: HTMLButtonElement | undefined) => {
    const all = items();
    current = button && all.includes(button) ? button : all[0];
    for (const b of all) b.tabIndex = b === current ? 0 : -1;
  };
  choose(undefined);
  new MutationObserver(() => choose(current?.isConnected ? current : undefined)).observe(list, { childList: true, subtree: true });
  list.addEventListener('focusin', (e) => {
    const button = (e.target as Element).closest<HTMLButtonElement>(selector);
    if (button) choose(button);
  });
  list.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const all = items();
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    const page = 10;
    const target =
      e.key === 'ArrowDown' ? all[Math.min(i + 1, all.length - 1)]
      : e.key === 'ArrowUp' ? all[Math.max(i - 1, 0)]
      : e.key === 'Home' ? all[0]
      : e.key === 'End' ? all[all.length - 1]
      : e.key === 'PageDown' ? all[Math.min(i + page, all.length - 1)]
      : e.key === 'PageUp' ? all[Math.max(i - page, 0)]
      : undefined;
    if (!target) return;
    e.preventDefault();
    choose(target);
    target.focus();
  });
}
