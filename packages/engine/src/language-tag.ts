/**
 * A language tag in its standard form: "en" for "eng", "hi-IN" for "hin_in". Many books give their
 * language as a three-letter code; voices and languages are listed by the two-letter one, so
 * tags are put in one form before they are compared (issue 47). A tag that isn't valid comes
 * back as it was, trimmed.
 */
export function canonicalLanguage(lang: string): string {
  const tag = lang.trim().replace(/_/g, '-');
  if (!tag) return '';
  try {
    return Intl.getCanonicalLocales(tag)[0] ?? tag;
  } catch {
    return tag;
  }
}
