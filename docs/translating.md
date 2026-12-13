# Translating AbleRead

AbleRead's Windows and Android apps use the same translations. Anyone can translate them. We review a translation, accept it, and it ships in the next release of both apps.

## For translators

You don't need to know any programming.

1. Open AbleRead's translation project (link coming soon: see "Setting up the translation site" below).
2. Pick your language, or ask us to add it.
3. Translate the English text, one line at a time. Your work is saved as you go.

Some things to know:

- **Words in braces stay as they are.** In `Opened {title}`, keep `{title}` and move it to where it belongs in your language. AbleRead puts the book's title there. Don't translate the word inside the braces.
- **The `&` in menu names marks the access key** (`&File` is read as "File", with Alt+F as its key). Put `&` before a letter of your translation. In each menu, give each item a different letter.
- **Counts have a form for each number.** "1 book" and "3 books" are one entry. Your language may need more forms (Polish has several, for example), and the translation site shows a box for each form your language needs.
- **Keep key names in English** (Control, Shift, Alt, F6, Page Down). Screen readers and keyboards use those names.
- **Keep it short and plain.** Screen readers read every word. Many readers are new to computers.
- **Leave a line blank if you're not sure of it.** The app shows the English for any line that isn't translated yet.

AbleRead is open source under the Apache License 2.0, and translations are shared under the same licence, so anyone may use and improve them.

A language is included in the apps once at least 80% of it is translated. Readers then choose it in Settings, under **App language** (General on Windows, Language on Android). That setting starts as "Same as Windows" or "Same as the phone".

## For maintainers

### How it works

- **One file per language.** The translations are in `locales/<language>.json` at the root of the repository, for example `locales/hi.json` or `locales/pt-BR.json`.
- **The English text is the key.** Each file maps the English text to its translation. `locales/en.json` is the template, and nobody edits it by hand.
- **Wrapping text for translation.** In the code, wrap any text a reader sees:
  - TypeScript: `t('Opened {title}', { title })` and `tp('{count} book', '{count} books', n)`.
  - Dart: `t('Opened {title}', {'title': title})` and `tp('{count} book', '{count} books', n)`.
  - Don't build sentences from pieces or put variables inside the string. Use placeholders.
- **The Windows window.** The text of the Windows app's window (`apps/desktop/src/renderer/index.html`) is translated as it loads, so the HTML stays in plain English. Labels, `aria-label`, `title`, `placeholder` and `alt` are all included.
- **Updating the template.** After changing any wrapped text, run `npm run i18n:extract` and commit the new `locales/en.json`.
- **Checks.** `npm run i18n:check` checks each language: the file must be valid JSON, and each translation must have the same placeholders as its English. It also reports how much of each language is translated. The **Translations** GitHub check runs it on every push and pull request.
- **Seeing what's left.** `npm run i18n:pseudo` writes `locales/en-XA.json`, a test language that shows every translated string in capitals inside ⟦ ⟧. Rebuild the app, choose "English (Pseudo-Accents)" in Settings, and any text still in plain English hasn't been wrapped yet. Git ignores that file. Delete it when you're done.
- **Builds.** Both apps' builds use `scripts/locales.mjs`. It includes English and every language at least 80% translated. To build with a different threshold, set `ABLEREAD_MIN_TRANSLATED`, for example to 0 to try a new language early.
- **Right to left.** Arabic, Urdu, Persian, Hebrew and other right-to-left languages turn the app's layout around. Book text follows the book's own direction, whatever language the app is in.

### Setting up the translation site

We recommend **Hosted Weblate** (hosted.weblate.org). It's free for open-source projects, and it's built for this kind of community work: translators sign up themselves, others can review their work, and each change goes back to GitHub as a pull request that the Translations check runs on. Crowdin, which is also free for open-source projects, would work the same way.

To set up the Weblate component:

- **Repository:** `https://github.com/anubhav9001/ableread`, branch `main`.
- **File format:** "i18next JSON file v4". Our plural keys (`_one`, `_other`) are the i18next v4 style, so Weblate shows a box for each plural form. Many keys contain full stops, so after the first sync, check that Weblate's first pull request leaves `locales/en.json` unchanged. If it splits keys at the full stops, use plain "JSON file" instead and translate the plural forms as separate lines.
- **File mask:** `locales/*.json`.
- **Monolingual base language file:** `locales/en.json`. Turn "Edit base file" off.
- **Template for new translations:** `locales/en.json`.
- **Plurals:** keys ending `_one`, `_other` (and `_few`, `_many` and so on).
- **Push changes:** to a fork, as pull requests. Add Weblate's GitHub user so it can open them.
- **Add-ons:** "Cleanup translation files", and "Squash Git commits" (per language).
- **Review:** turn on "Enable reviews" and pick reviewers for each language, so that someone who reads the language approves each translation before it is merged.

To accept translations, review and merge Weblate's pull request once the Translations check passes. The next build includes them.
