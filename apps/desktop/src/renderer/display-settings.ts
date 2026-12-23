import { DEFAULT_DISPLAY, DISPLAY_CHOICES, displayColours, displayCss, normalizeDisplay, type DisplaySettings } from '@ableread/web-view';
import { t } from '../shared/i18n';

/**
 * A shared display choice's words (web-view's DISPLAY_CHOICES are in English) in the app's
 * language. Listed here as literals so scripts/i18n.mjs extract finds them.
 */
function choiceLabel(text: string): string {
  const percent = /^(\d+) percent$/.exec(text);
  if (percent) return t('{percent} percent', { percent: percent[1]! });
  const words: Record<string, string> = {
    "The book's own": t("The book's own"),
    'Sans serif (plain)': t('Sans serif (plain)'),
    Serif: t('Serif'),
    'Wide and readable (Verdana)': t('Wide and readable (Verdana)'),
    'Even width (monospace)': t('Even width (monospace)'),
    Normal: t('Normal'),
    'Tight (1.2)': t('Tight (1.2)'),
    'Double (2)': t('Double (2)'),
    'Triple (3)': t('Triple (3)'),
    Wider: t('Wider'),
    Widest: t('Widest'),
    'Full width (narrow margins)': t('Full width (narrow margins)'),
    'Narrow column (wide margins)': t('Narrow column (wide margins)'),
    'Follow the app (light or dark)': t('Follow the app (light or dark)'),
    'White on black': t('White on black'),
    'Black on white': t('Black on white'),
    'Yellow on black': t('Yellow on black'),
    'White on dark blue': t('White on dark blue'),
    'Black on yellow': t('Black on yellow'),
    'Dark brown on cream (sepia)': t('Dark brown on cream (sepia)'),
    'Your own colours': t('Your own colours'),
    'By phrase (the paragraph or line being read)': t('By phrase (the paragraph or line being read)'),
    'By sentence': t('By sentence'),
    'By word': t('By word'),
    Off: t('Off'),
    Yellow: t('Yellow'),
    Green: t('Green'),
    'Light blue': t('Light blue'),
    Pink: t('Pink'),
    'Underline only': t('Underline only'),
  };
  return words[text] ?? text;
}

/** The book text's normal size in px (1.15rem), side margin and line length, as in styles.css. */
const BASE_PX = 18.4;

/**
 * The Display part of Settings: how the book's text looks (shared rules in web-view, display.ts).
 * Builds its controls from the shared list of choices, applies each change at once to the book text,
 * and hands the settings back to be saved.
 */
export class DisplaySettingsView {
  private settings: DisplaySettings;
  private readonly style = document.createElement('style');
  private readonly controls = new Map<keyof DisplaySettings, HTMLInputElement | HTMLSelectElement>();
  private readonly custom: HTMLElement;

  constructor(
    private readonly fieldset: HTMLElement,
    stored: unknown,
    private readonly save: (settings: DisplaySettings) => void,
    /** Where sample text shows the choices (hidden from screen readers). */
    private readonly preview: HTMLElement,
  ) {
    this.settings = normalizeDisplay(stored);
    this.style.id = 'ui-display-style';
    document.head.append(this.style);

    this.select('font', t('Typeface'), DISPLAY_CHOICES.font);
    this.select('size', t('Text size'), DISPLAY_CHOICES.size);
    this.check('bold', t('Bold text'));
    this.select('line', t('Line spacing'), DISPLAY_CHOICES.line);
    this.select('word', t('Space between words'), DISPLAY_CHOICES.word);
    this.select('letter', t('Space between letters'), DISPLAY_CHOICES.letter);
    this.select('width', t('Line length and margins'), DISPLAY_CHOICES.width);
    this.check('justify', t("Keep the book's justified text (lines spread to both edges)"));
    this.colours();
    this.custom = document.createElement('div');
    this.custom.className = 'ui-display-custom';
    this.colour('fg', t('Text colour'));
    this.colour('bg', t('Background colour'));
    this.fieldset.append(this.custom);
    this.check('hidePages', t('Hide printed page numbers in the text'));
    this.select('highlight', t('Highlight while reading aloud'), DISPLAY_CHOICES.highlight);
    this.select('highlightColour', t('Highlight colour'), DISPLAY_CHOICES.highlightColour);
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.textContent = t('Reset display settings');
    reset.addEventListener('click', () => {
      this.settings = { ...DEFAULT_DISPLAY };
      this.changed();
    });
    this.fieldset.append(reset);
    this.apply();
  }

  /** The settings now (the highlight while reading aloud is applied by the renderer). */
  get current(): DisplaySettings {
    return this.settings;
  }

  /** Shows the current settings in the controls (when Settings opens). */
  refresh(): void {
    for (const [key, control] of this.controls) {
      if (control instanceof HTMLInputElement && control.type === 'checkbox') control.checked = this.settings[key] === true;
      else control.value = String(this.settings[key]);
    }
    for (const radio of this.fieldset.querySelectorAll<HTMLInputElement>('input[name="ui-display-colours"]')) radio.checked = radio.value === this.settings.colours;
    this.custom.hidden = this.settings.colours !== 'custom';
  }

  private changed(): void {
    this.refresh();
    this.apply();
    this.save(this.settings);
  }

  private apply(): void {
    // The sample marks its words as the phrase being read, whatever is marked in the book.
    const sample = { ...this.settings, highlight: this.settings.highlight === 'off' ? 'off' : 'phrase' } as DisplaySettings;
    this.style.textContent = displayCss('#ui-text', this.settings, BASE_PX, '24px', '46em') + '\n' + displayCss('#ui-display-preview', sample, BASE_PX, '24px', '46em');
    this.custom.hidden = this.settings.colours !== 'custom';
    this.drawPreview();
  }

  /** Two sentences in the chosen look, with the words marked that reading aloud would mark. */
  private drawPreview(): void {
    const reading = document.createElement('span');
    reading.className = 'current-phrase';
    const first = t('Reading is for everyone.');
    const rest = t('This is how the text of your books will look.');
    const p = document.createElement('p');
    if (this.settings.highlight === 'word') {
      const [word = '', ...words] = first.split(' ');
      reading.textContent = word;
      p.append(reading, ` ${words.join(' ')} ${rest}`);
    } else {
      reading.textContent = first;
      p.append(reading, ` ${rest}`);
    }
    this.preview.replaceChildren(p);
    const own = this.fieldset.querySelector<HTMLElement>('.theme-swatch[data-colours="custom"]');
    if (own) Object.assign(own.style, { color: this.settings.fg, backgroundColor: this.settings.bg });
  }

  /** The colour themes as cards that show them: radio buttons, each named in words. */
  private colours(): void {
    const group = document.createElement('fieldset');
    group.className = 'theme-swatches';
    const legend = document.createElement('legend');
    legend.textContent = t('Text and background colours');
    group.append(legend);
    for (const [value, text] of DISPLAY_CHOICES.colours) {
      const label = document.createElement('label');
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'ui-display-colours';
      radio.value = value;
      radio.checked = this.settings.colours === value;
      radio.addEventListener('change', () => {
        this.settings = normalizeDisplay({ ...this.settings, colours: value });
        this.changed();
      });
      const look = document.createElement('span');
      look.className = 'theme-swatch';
      look.dataset.colours = value;
      look.setAttribute('aria-hidden', 'true');
      look.textContent = 'Aa';
      const colours = displayColours({ ...this.settings, colours: value });
      if (colours) Object.assign(look.style, { color: colours.fg, backgroundColor: colours.bg });
      const name = document.createElement('span');
      name.textContent = choiceLabel(text);
      label.append(radio, look, name);
      group.append(label);
    }
    this.fieldset.append(group);
  }

  private select<K extends keyof DisplaySettings>(key: K, label: string, choices: readonly (readonly [DisplaySettings[K], string])[]): void {
    const id = `ui-display-${key}`;
    const l = document.createElement('label');
    l.htmlFor = id;
    l.textContent = label;
    const s = document.createElement('select');
    s.id = id;
    for (const [value, text] of choices) s.append(new Option(choiceLabel(text), String(value)));
    s.value = String(this.settings[key]);
    s.addEventListener('change', () => {
      const raw = s.value;
      const value = typeof DEFAULT_DISPLAY[key] === 'number' ? Number(raw) : raw;
      this.settings = normalizeDisplay({ ...this.settings, [key]: value });
      this.changed();
    });
    this.controls.set(key, s);
    this.fieldset.append(l, s);
  }

  private check(key: 'bold' | 'justify' | 'hidePages', label: string): void {
    const l = document.createElement('label');
    l.className = 'ui-check';
    const c = document.createElement('input');
    c.type = 'checkbox';
    c.checked = this.settings[key];
    c.addEventListener('change', () => {
      this.settings = { ...this.settings, [key]: c.checked };
      this.changed();
    });
    l.append(c, ` ${label}`);
    this.controls.set(key, c);
    this.fieldset.append(l);
  }

  private colour(key: 'fg' | 'bg', label: string): void {
    const id = `ui-display-${key}`;
    const l = document.createElement('label');
    l.htmlFor = id;
    l.textContent = label;
    const c = document.createElement('input');
    c.type = 'color';
    c.id = id;
    c.value = this.settings[key];
    c.addEventListener('change', () => {
      this.settings = normalizeDisplay({ ...this.settings, [key]: c.value });
      this.changed();
    });
    this.controls.set(key, c);
    this.custom.append(l, c);
  }
}
