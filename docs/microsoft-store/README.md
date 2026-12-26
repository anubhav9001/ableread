# Publishing AbleRead on the Microsoft Store

Everything needed to put the Windows app on the Microsoft Store, in order. Microsoft's rules were read on 23 December 2026; links are at the end.

## The route

**An MSIX package, from a company account, published as a beta for everyone.** Decided on 23 December 2026; before that, the plan was a private audience first.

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

makes two packages of the current code in `apps/desktop/release/store`: x64 (Intel and AMD) and arm64. Upload both. They are not signed; Microsoft signs them.

- Settings: `apps/desktop/electron-builder.store.mjs`. The installer (`npm run dist`) is not affected.
- Icons: `npx electron docs/brand/make-store-icons.mjs` draws them from the logo into `apps/desktop/assets/appx`.
- **Version number:** the Store refuses a version that starts with 0, so the package's first number is always one more than AbleRead's: 0.16.0 is 1.16.0.0 and 1.0.0 will be 2.0.0.0. AbleRead still shows its own version.
- The builder downloads Microsoft's packaging tools (8.3 MB) the first time. If it stops with "spawn UNKNOWN" when run from the Claude app, copy the tools' `arm64` or `x64` folder out of AppData\Local and name the copy in `ELECTRON_BUILDER_WINDOWS_KITS_PATH`.

### Checks on the installed package

Done on 23 December 2026 with an arm64 package of the new look (then numbered 0.15.1), on Windows 11 with Developer Mode on:

- [x] Installs, starts from the Start menu, and shows its books.
- [x] Opening an EPUB from Windows ("Open with"): AbleRead starts and receives the file.
- [x] Open log folder. It needed a fix: on a computer that never had AbleRead, Windows keeps the Store app's data in a private folder (`%LOCALAPPDATA%\Packages\SakshamTrust.AbleRead_9bfje4hbfaqca\LocalCache`), which File Explorer doesn't find at the usual address.
- [x] The Sugamya Pustakalaya sign-in is remembered after a restart (tested with a made-up account, without contacting the library).
- [x] The app can save a file in Documents.
- [x] NVDA's library and the Windows text box load.
- [x] **Listen with NVDA** in the installed app (reads fine, 23 December 2026, but with the new look).
- [ ] **Listen with NVDA** in the 0.15.1 package being sent.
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
| Support contact | The account's own details (address, phone, helpline@saksham.org), shown on the Store page |
| Audience | Public, and discoverable in the Store |
| Subcategory | E-reader |
| Personal information | Yes (the library sign-in), with the privacy policy address above |
| OneDrive backup of the app's data | No: the privacy policy says it stays on the device |
| "Tested to meet accessibility guidelines" | Not ticked yet: JAWS and Narrator are still to be checked |

**Description**

    AbleRead by Saksham. BETA: this is an early version of AbleRead. It works, and we are still improving it. Please tell us about any problem from Help, Report a problem.

    AbleRead is a book reader made for people who read with a screen reader, by voice, or in braille. It opens DAISY, EPUB and eBraille books, reads them aloud, and works with NVDA, JAWS and Narrator.

    It is made by Saksham with blind and low-vision readers.

    READ YOUR WAY
    • Books with text: read the book yourself, or press Play to hear them in a Windows voice.
    • Talking books: play the recorded human narration (DAISY audio).
    • Books with text and audio: hear the narration while each phrase is highlighted, or choose a Windows voice instead.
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

The Store title is **AbleRead by Saksham**: the Store's rules don't allow descriptive words in a title, so "beta" is said in the description.

**Screenshots:** in `docs/microsoft-store/screenshots`, 1920 x 1080, taken from the version being sent, with the app's own sample book. Take new ones when the new look is sent.

**Age rating** (IARC questionnaire, 23 December 2026). App type: *All Other App Types*.

- Rating-relevant content in the app package: No. Users share content, location, digital goods, rewards, age-restricted products, web browser, news or educational product: No. Ratings from a board or physical media: No.
- **Online content: Yes.** IARC counts content offered from an online catalogue, so the books in Project Gutenberg and Sugamya Pustakalaya count. Books people open from their own computer don't.
- Those books can contain violence, sexual material, offensive language (all four kinds) and drugs: Yes, in text and in pictures. Gory images and nudity: Yes. Pornographic images: No. None of it is the purpose of the app.
- Ratings in the preview: IARC and Microsoft 12+, ESRB Teen, PEGI Parental Guidance Recommended, USK 16+, Brazil 16, Chile 14, Russia 18+.

**Restricted capability:** the package uses `runFullTrust`, as every desktop app in MSIX does. If Partner Center asks why:

    AbleRead is a Windows desktop app (Electron). It needs full trust to run as a desktop app, to open the book files the user chooses, and to speak through the user's screen reader with NVDA's published controller library.

**Notes for certification**

    Most of the app works without signing in: choose Try a sample book, open a book from the computer, or download one from Project Gutenberg (Online libraries). Only downloads from Sugamya Pustakalaya need an account. Everything can be used from the keyboard; F1 opens Help.

Microsoft asks for a working test account if any part needs a sign-in. **Someone at Saksham enters it in Partner Center; it is not written here.**

## 5. A public beta

- Anyone can find and install it. **A public app can't be changed to a private audience later**, but it can be hidden from search or made unavailable to new people.
- The beta ends when version 1.0 is sent: take the BETA lines out of the description.

## Decisions

**Status.** 0.15.1 was sent for certification on 23 December 2026 and was live by 25 December. The update to 0.16.0 (Store version 1.16.0.0, the new look) was sent on 25 December 2026. It is published automatically once Microsoft approves it.

**Which version.** The first Store version is the **0.15.1 that testers have** (commit `4c4e334`, Store version 1.15.1.0), with one change: the Open log folder fix. It was built in a separate copy of that commit and compared with the testers' installers, file by file. The new look follows as 0.16.0, once testers have tried it. **Never send a package built from newer code under an old version number:** raise the version in `apps/desktop/package.json` first.

## Links

- [Open a developer account](https://learn.microsoft.com/en-us/windows/apps/publish/partner-center/open-a-developer-account)
- [Package requirements](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/app-package-requirements)
- [Visibility and private audience](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/visibility-options)
- [Store policies](https://learn.microsoft.com/en-us/windows/apps/publish/store-policies)
- [electron-builder: AppX](https://www.electron.build/docs/appx)
