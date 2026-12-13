/**
 * The app's words in the reader's language (issue #27).
 *
 * Translations live in locales/<language>.json at the repository root, shared with the Android
 * app. Each key is the English text itself, so code wraps its English in t() and the window's
 * HTML is translated as it stands (renderer/translate-dom.ts). A missing or empty translation
 * falls back to English.
 *
 * - Placeholders: t('Opened {title}', { title }).
 * - Plurals: tp('{count} book', '{count} books', n): the files hold "<other>_one", "<other>_other"
 *   and, for languages that need them, "_two", "_few", "_many" (Intl.PluralRules categories).
 *
 * scripts/i18n.mjs extract finds every t() and tp() call and writes locales/en.json, which is
 * the template translators work from; scripts/i18n.mjs check checks each translation.
 */

export type Messages = Record<string, string>;
export type Vars = Record<string, string | number>;

/** Every language bundled into the app (built in from locales/ by build.mjs). */
declare const __LOCALES__: Record<string, Messages>;
const LOCALES: Record<string, Messages> = typeof __LOCALES__ === 'undefined' ? {} : __LOCALES__;

/** Right-to-left app languages: the window is laid out right to left. */
const RTL = new Set(['ar', 'fa', 'he', 'ur', 'ps', 'sd', 'ks', 'ug', 'yi', 'dv']);

let lang = 'en';
let messages: Messages = LOCALES.en ?? {};
let plurals = new Intl.PluralRules('en');

/** The languages there are translations for, English first, each with its name in itself. */
export function availableLanguages(): { code: string; name: string }[] {
  const codes = Object.keys(LOCALES).filter((c) => c === 'en' || Object.values(LOCALES[c]!).some((v) => v));
  if (!codes.includes('en')) codes.unshift('en');
  return codes
    .map((code) => ({ code, name: nativeName(code) }))
    .sort((a, b) => (a.code === 'en' ? -1 : b.code === 'en' ? 1 : a.name.localeCompare(b.name)));
}

function nativeName(code: string): string {
  try {
    const name = new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code;
    return name.charAt(0).toLocaleUpperCase(code) + name.slice(1);
  } catch {
    return code;
  }
}

/**
 * The language to use for a choice ("auto" or a code) and the system's preferred languages:
 * an exact match (pt-BR) first, then the language alone (pt), else English.
 */
export function resolveLanguage(choice: string, systemLanguages: readonly string[]): string {
  const have = new Set(availableLanguages().map((l) => l.code));
  const wanted = choice && choice !== 'auto' ? [choice] : [...systemLanguages];
  for (const w of wanted) {
    if (have.has(w)) return w;
    const base = w.split(/[-_]/)[0]!.toLowerCase();
    if (have.has(base)) return base;
  }
  return 'en';
}

export function setLanguage(code: string): void {
  lang = LOCALES[code] ? code : 'en';
  // English values fill in anything the language hasn't translated yet.
  messages = { ...LOCALES.en, ...Object.fromEntries(Object.entries(LOCALES[lang] ?? {}).filter(([, v]) => v)) };
  plurals = new Intl.PluralRules(lang);
}

export function language(): string {
  return lang;
}

export function isRtl(code = lang): boolean {
  return RTL.has(code.split(/[-_]/)[0]!);
}

function fill(text: string, vars?: Vars): string {
  return vars ? text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole)) : text;
}

/** The English text in the reader's language. */
export function t(english: string, vars?: Vars): string {
  return fill(messages[english] || english, vars);
}

/** A count with its words: tp('{count} book', '{count} books', 3) gives "3 books". */
export function tp(one: string, other: string, count: number, vars?: Vars): string {
  const form = messages[`${other}_${plurals.select(count)}`] || messages[`${other}_other`] || (count === 1 ? one : other);
  return fill(form, { count, ...vars });
}

/**
 * For translating fixed text that isn't in a t() call (the window's HTML): the text, or
 * undefined when the language has no translation for it.
 */
export function lookup(english: string): string | undefined {
  return messages[english] || undefined;
}
