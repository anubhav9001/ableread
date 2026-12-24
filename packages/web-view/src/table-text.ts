/**
 * Tables in the phone's screen reader mode, read as on Windows (plain-text.ts): a line saying how
 * big the table is, each row as one line with its column headings, and "End of table". TalkBack
 * stopped on every cell by itself, with no column heading, so a row was hard to follow.
 *
 * The first line is a button that opens the real table (see reader.ts), to move about it by cell.
 */

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
/** A table with any of these inside stays a real table: as lines, they would be lost. */
const TOO_RICH = 'table, ul, ol, dl, h1, h2, h3, h4, h5, h6, [role="heading"], [data-answer], pre, figure';

/** The app's own words, not the book's: highlights and the voice leave them out. */
function appText(text: string): HTMLElement {
  const span = document.createElement('span');
  span.dataset.app = '';
  span.textContent = text;
  return span;
}

const idsOf = (el: HTMLElement) => [el.dataset.id, ...(el.dataset.ids?.split(' ') ?? [])].filter((id): id is string => !!id);
function addIds(to: HTMLElement, ids: string[]): void {
  if (ids.length) to.dataset.ids = [to.dataset.ids, ...ids].filter(Boolean).join(' ');
}

/** The table on its own, for the window it opens in: no ids, block numbers or working links. */
function plainTable(table: HTMLTableElement): HTMLTableElement {
  const copy = table.cloneNode(true) as HTMLTableElement;
  for (const el of [copy, ...Array.from(copy.querySelectorAll<HTMLElement>('*'))]) {
    for (const a of ['id', 'data-id', 'data-ids', 'data-block', 'data-target', 'href', 'headers']) el.removeAttribute(a);
  }
  return copy;
}

/**
 * Turns the tables of a simplified document (book-page-view.ts) into lines of text. Every block
 * keeps its number and every id can still be found. `open` gets each button with its real table.
 */
export function tablesAsText(root: ParentNode, open: Map<Element, HTMLTableElement>): void {
  for (const table of Array.from(root.querySelectorAll('table'))) {
    const rows = Array.from(table.rows);
    const columns = Math.max(0, ...rows.map((r) => r.cells.length));
    // A single cell is only a box around some text.
    if (table.parentElement?.closest('table') || table.querySelector(TOO_RICH) || rows.length * columns < 2) continue;

    const first = rows[0]!;
    const isHeader = first.cells.length > 1 && (first.parentElement?.localName === 'thead' || Array.from(first.cells).every((c) => c.localName === 'th'));
    const names = isHeader ? Array.from(first.cells, (c) => clean(c.textContent)) : [];

    const box = document.createElement('div');
    box.className = 'table-text';
    for (const a of ['lang', 'dir']) if (table.hasAttribute(a)) box.setAttribute(a, table.getAttribute(a)!);
    addIds(box, idsOf(table));
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'table-open';
    button.dataset.app = '';
    button.textContent = `Table, ${rows.length} row${rows.length === 1 ? '' : 's'}, ${columns} column${columns === 1 ? '' : 's'}. Opens as a table.`;
    open.set(button, plainTable(table));
    box.append(button);

    if (table.caption) box.append(asInline(table.caption, 'p'));
    for (const row of rows) {
      const line = document.createElement('p');
      line.className = 'table-row';
      addIds(line, [...(row.parentElement && row.parentElement !== table && row === (row.parentElement as HTMLTableSectionElement).rows[0] ? idsOf(row.parentElement) : []), ...idsOf(row)]);
      Array.from(row.cells).forEach((cell, i) => {
        // A pause to the ear, where Windows shows a bar that TalkBack would say.
        if (i) line.append(appText('; '));
        if (row !== first && names[i] && clean(cell.textContent)) line.append(appText(`${names[i]}: `));
        line.append(asInline(cell, 'span'));
      });
      box.append(line);
    }
    const end = document.createElement('p');
    end.className = 'table-end';
    end.append(appText('End of table'));
    box.append(end);
    table.replaceWith(box);
  }
}

/** A cell (or caption) with the blocks inside it as plain spans, so its row is one piece for TalkBack. */
function asInline(cell: HTMLElement, tag: 'p' | 'span'): HTMLElement {
  const swap = (el: HTMLElement, to: string): HTMLElement => {
    const out = document.createElement(to);
    for (const a of ['lang', 'dir', 'data-id', 'data-ids', 'data-block', 'data-skip']) {
      if (el.hasAttribute(a)) out.setAttribute(a, el.getAttribute(a)!);
    }
    out.append(...Array.from(el.childNodes));
    return out;
  };
  for (const el of Array.from(cell.querySelectorAll<HTMLElement>('*')).reverse()) {
    // Links stay links. Chrome makes an item of any element with an id of its own.
    if (el.localName === 'a') continue;
    if (el.localName === 'span') {
      el.removeAttribute('id');
      continue;
    }
    // Two paragraphs in a cell stay two words apart.
    el.replaceWith(' ', swap(el, 'span'), ' ');
  }
  const out = swap(cell, tag);
  out.normalize();
  // No space before the "; " that follows.
  const texts: Text[] = [];
  const walker = document.createTreeWalker(out, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) texts.push(n as Text);
  for (const t of texts) {
    t.data = t.data.trimStart();
    if (t.data) break;
  }
  for (const t of texts.reverse()) {
    t.data = t.data.trimEnd();
    if (t.data) break;
  }
  return out;
}
