# Translating AbleRead

AbleRead's Windows and Android apps use the same translations. Anyone can translate them. We review a translation, accept it, and it ships in the next release of both apps.

## For translators

You don't need to know any programming.

1. Open [AbleRead on Hosted Weblate](https://hosted.weblate.org/engage/ableread/) and sign in (with GitHub, Google or an email address).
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

### The translation site

AbleRead is translated on [Hosted Weblate](https://hosted.weblate.org/projects/ableread/) (project `ableread`, component `apps`), set up as below.

#### Settings used

Hosted Weblate is free for open-source projects. Translators sign up themselves, others can review their work, and each change comes back to GitHub as a pull request that the Translations check runs on. (Crowdin would work the same way, if we ever move.)

- **Version control:** "GitHub pull request", repository `https://github.com/anubhav9001/ableread.git`, branch `main`. Weblate pushes to its own fork and opens pull requests labelled `translations`, so it needs no write access to this repository.
- **File format:** "i18next JSON file v4", indent 2. Our plural keys (`_one`, `_other`) are the i18next v4 style, so Weblate shows a box for each plural form; keys with full stops come through whole. A key must not be used both with `t()` and as a `tp()` plural (Weblate would see it twice); `scripts/i18n.mjs` reports it.
- **File mask:** `locales/*.json`. **Monolingual base language file:** `locales/en.json`, with "Edit base file" off: the English comes from the code (`npm run i18n:extract`), never from Weblate.
- **Source code links:** `https://github.com/anubhav9001/ableread/blob/{{branch}}/{{filename}}#L{{line}}`.
- **Add-ons:** "Cleanup translation files", and "Squash Git commits" (per language).
- **Review:** turn on "Enable reviews" and pick reviewers for each language, so that someone who reads the language approves each translation before it is merged.

To accept translations, review and merge Weblate's pull request once the Translations check passes. The next build includes them.

### AI suggestions

Weblate's own machine translation isn't accurate enough for us. Instead, Claude writes a first draft of each line, using the rules above, and the drafts go to Weblate as **suggestions**. A suggestion is not a translation until a translator accepts it or writes a better one, so a person checks every line.

1. **Make the workbook.** `node scripts/translate-sheet.mjs export` writes `translation-work/AbleRead-translations.xlsx`, which Git ignores. It has one sheet for each language on Weblate, with the English, notes for each line and what Weblate already has. Lines with a number get one line for each plural form of that language (Arabic has six). Run it again after new English is added: drafts of unchanged English are kept.
2. **Draft with AI.** `node scripts/translate-sheet.mjs ai` fills the **AI suggestion** column, 50 lines at a time, for lines Weblate doesn't have yet. It needs a Claude API key (create one at platform.claude.com, under API keys) as `ANTHROPIC_API_KEY` in `config.local.json`, which Git ignores. Keep it out of the Windows environment variables, where it would also change what Claude Code is billed to. `ant auth login` works too. Add `--langs hi` for one language and `--limit 50` to try a few lines first. The run costs a few dollars per language.
   To use another translation service instead, give it a file with the columns ID, English, translation and Notes, where ID *n* is row *n* of that language's sheet. Bring the result back with `node scripts/translate-sheet.mjs import <file.xlsx> --langs hi`. It goes into the same column, is checked the same way, and still reaches Weblate only as suggestions.
3. **Look it over (optional).** Open the workbook. The **Check** column shows lines with a missing `{placeholder}` or menu `&`. To correct a draft before it goes to Weblate, type the better text in **Your change**.
4. **Send to Weblate.** `node scripts/translate-sheet.mjs suggest --upload` sends the drafts as suggestions. It needs your Weblate API key as `WEBLATE_TOKEN` in `config.local.json` (on Weblate: your profile, **API access**). Lines with a problem in the Check column, and lines a translator has already done, are left out. Without `--upload`, it only writes `translation-work/upload/<language>.json`. You can also upload that file yourself on Weblate (the language's page, **Files**, **Upload translation**, choosing **Add as suggestion**).
5. **Translators review on Weblate.** Each line shows the suggestion. The translator accepts it, or edits it and saves.
6. **Merge.** Weblate opens a pull request with the accepted translations, and the Translations check runs on it. Merge it, and the next build includes every language that is at least 80% translated.

Weblate must have the latest English first, or new lines come back as "not found". After `npm run i18n:extract` is pushed, Weblate picks up the change itself if the GitHub webhook is set up; otherwise press **Update** on the component's **Repository maintenance** page.
