# Publishing AbleRead on the Microsoft Store

Everything needed to put the Windows app on the Microsoft Store, in order. Microsoft's rules were read on 23 December 2026; links are at the end.

## The route

**An MSIX package, from a company account, tested by a private audience first.**

| | MSIX package (chosen) | Our present installer (.exe) |
|---|---|---|
| Code signing certificate | Not needed: Microsoft signs it | We must buy one and sign every version |
| Updates | Automatic | Not sent by the Store to people who have the app |
| Hosting | Microsoft | We host each version ourselves |

The installer (`AbleRead-Setup-<version>.exe`) can go on being given out as now.

## 1. The account (done)

A Company account in the name **Saksham Trust**. Microsoft's email of 23 December 2026 says company verification is complete. On the same day Partner Center still showed "Employment Verification" in progress: check it again before the first submission (Account settings, Legal info, verification summary page).

## 2. The names and the package identity (done)

Reserved on 23 December 2026, both for the same app: **AbleRead** and **AbleRead by Saksham**. The app must be submitted by about **23 March 2027**, or the names are lost. The trademark check on the name (see `docs/play-store`) should be cleared before the public release.

The package must contain these values, exactly. They are not secret.

| | |
|---|---|
| Package/Identity/Name | `SakshamTrust.AbleRead` |
| Package/Identity/Publisher | `CN=79E5299A-F592-43F5-9597-FD7541C954F6` |
| Package/Properties/PublisherDisplayName | `Saksham Trust` |
| Store ID | `9NN5H4SGJMGZ` |
| Store page, once published | <https://apps.microsoft.com/detail/9NN5H4SGJMGZ> |

## 3. Make the package (in this repository)

    npm --prefix apps/desktop run dist:store

makes two packages in `apps/desktop/release/store`: x64 (Intel and AMD) and arm64. Upload both. They are not signed; Microsoft signs them.

- Settings: `apps/desktop/electron-builder.store.mjs`. The installer (`npm run dist`) is not affected.
- Icons: `npx electron docs/brand/make-store-icons.mjs` draws them from the logo into `apps/desktop/assets/appx`.
- **Version number:** the Store refuses a version that starts with 0, so the package's first number is always one more than AbleRead's: 0.16.0 is 1.16.0.0 and 1.0.0 will be 2.0.0.0. AbleRead still shows its own version.
- The builder downloads Microsoft's packaging tools (8.3 MB) the first time. If it stops with "spawn UNKNOWN" when run from the Claude app, copy the tools' `arm64` or `x64` folder out of AppData\Local and name the copy in `ELECTRON_BUILDER_WINDOWS_KITS_PATH`.

### Checks on the installed package

Done on 23 December 2026 with the arm64 package of 0.15.1, on Windows 11 with Developer Mode on:

- [x] Installs, starts from the Start menu, and shows its books.
- [x] Opening an EPUB from Windows ("Open with"): AbleRead starts and receives the file.
- [x] Open log folder. It needed a fix: on a computer that never had AbleRead, Windows keeps the Store app's data in a private folder (`%LOCALAPPDATA%\Packages\SakshamTrust.AbleRead_9bfje4hbfaqca\LocalCache`), which File Explorer doesn't find at the usual address.
- [x] The Sugamya Pustakalaya sign-in is remembered after a restart (tested with a made-up account, without contacting the library).
- [x] The app can save a file in Documents.
- [x] NVDA's library and the Windows text box load.
- [x] **Listen with NVDA** in the installed app (reads fine, 23 December 2026).
- [ ] **Listen with JAWS and Narrator** in the installed app.
- [ ] The x64 package, installed on an Intel or AMD computer.

What to tell testers:

- If the installer version is or was on the computer, the Store version uses the **same** books, places and settings. Don't run both at once.
- If it never was, uninstalling the Store version also deletes the books downloaded in it.
- With both versions installed, the Start menu shows two entries called AbleRead. Help, About AbleRead shows which one is open.

## 4. Store listing

| Field | Answer |
|---|---|
| Price | Free |
| Category | Books & reference |
| Privacy policy | https://github.com/anubhav9001/ableread/blob/main/docs/privacy-policy.md |
| Website | https://saksham.org |
| Support contact | info@saksham.org |
| Audience at first | Private audience |

**Description**

    AbleRead is a book reader made for people who read with a screen reader, by voice, or in braille. It opens DAISY, EPUB and eBraille books, reads them aloud, and works with NVDA, JAWS and Narrator.

    It is made by Saksham with blind and low-vision readers.

    READ YOUR WAY
    • Text only: read the book yourself, or press Play to hear it in a Windows voice.
    • Audio only: play the book's recorded human narration (DAISY talking books).
    • Text and audio: hear the narration while each phrase is highlighted.
    • Screen reader mode: the whole book as one page of plain text, read with your screen reader's own keys.

    MOVE AROUND A BOOK QUICKLY
    • Next and previous phrase, heading, page and section, all from the keyboard.
    • Go to any printed page number.
    • Table of contents, bookmarks, highlights and notes.

    BOOKS FROM ONLINE LIBRARIES
    • Sugamya Pustakalaya: India's online library of accessible books for people with print disabilities. Sign in, search or browse, ask for a book and download it into AbleRead. You need a Sugamya Pustakalaya account to download.
    • Project Gutenberg: tens of thousands of free classics.
    • Or open EPUB, DAISY 2.02, DAISY 3 and eBraille books from your computer.

    COMFORTABLE TO READ
    • Choose the typeface, text size, spacing and colours.
    • Choose the reading speed and the Windows voice.
    • AbleRead remembers your place in every book.

    PRIVATE
    No ads and no tracking. Your books, places and bookmarks stay on your computer.

    AbleRead is free, from Saksham, a non-profit organization working with persons with disabilities in India. It is also being made for Android.

**Screenshots:** take these from the new design, once it is final: My books, reading aloud with the phrase highlighted, contents, screen reader mode, online libraries, Settings. No copyrighted book covers.

**Age rating:** the same answers as for Google Play (`docs/play-store`, Content rating).

**Restricted capability:** the package uses `runFullTrust`, as every desktop app in MSIX does. If Partner Center asks why:

    AbleRead is a Windows desktop app (Electron). It needs full trust to run as a desktop app, to open the book files the user chooses, and to speak through the user's screen reader with NVDA's published controller library.

**Notes for certification**

    Most of the app works without signing in: choose Try a sample book, open a book from the computer, or download one from Project Gutenberg (Online libraries). Only downloads from Sugamya Pustakalaya need an account. Everything can be used from the keyboard; F1 opens Help.

Microsoft asks for a working test account if any part needs a sign-in. **Someone at Saksham enters it in Partner Center; it is not written here.**

## 5. Test privately, then go public

- **Private audience:** a list of testers' email addresses. Only they can see and install the app.
- Each tester needs a **personal Microsoft account**. Work and school accounts don't work for this.
- They install from a link that Partner Center gives us.
- To go public later, send a new submission with the audience changed to Public. A public app can't be made private again.

## Decisions

**When.** Proposed: the first Store package is the same build as the next tester build, with all three phases of the new look.

## Links

- [Open a developer account](https://learn.microsoft.com/en-us/windows/apps/publish/partner-center/open-a-developer-account)
- [Package requirements](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/app-package-requirements)
- [Visibility and private audience](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/visibility-options)
- [Store policies](https://learn.microsoft.com/en-us/windows/apps/publish/store-policies)
- [electron-builder: AppX](https://www.electron.build/docs/appx)
