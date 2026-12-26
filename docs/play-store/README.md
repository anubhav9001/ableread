# Publishing AbleRead on Google Play

Everything needed to fill in Google Play Console for AbleRead, in the order Play Console asks for it. Account: Saksham's organization developer account. First release: **closed testing**.

| | |
|---|---|
| App ID (package name) | `org.saksham.ableread` (permanent) |
| App bundle | `AbleRead-0.13.0.aab` (version 0.13.0, version code 29), in the release folders |
| Signing | Play App Signing: Google keeps the app signing key; our keystore (see `apps/mobile/android/key.properties`, not in git) is the **upload key** |
| Category | Books & Reference |
| Privacy policy URL | https://github.com/anubhav9001/ableread/blob/main/docs/privacy-policy.md |
| Contact email | info@saksham.org |
| Website | https://saksham.org |

## 1. Create the app

Play Console, **All apps, Create app**:

| Field | Answer |
|---|---|
| App name | AbleRead |
| Default language | English (India), en-IN |
| App or game | App |
| Free or paid | Free (this can't be changed to paid later) |
| Declarations | Tick Developer Program Policies and US export laws |

## 2. Store listing (Grow, Store presence, Main store listing)

**App name** (30 characters at most)

    AbleRead

**Short description** (80 at most; this one is 78)

    Read DAISY, EPUB and eBraille books aloud or with a screen reader. By Saksham.

**Full description** (4,000 at most)

    AbleRead is a book reader made for people who read with a screen reader, by voice, or in braille. It opens DAISY, EPUB and eBraille books, reads them aloud, and works smoothly with TalkBack.

    Made by Saksham with blind and low-vision readers, AbleRead puts the screen reader experience first.

    READ YOUR WAY
    • Books with text: read the book yourself with TalkBack, or press Play to hear them in the phone's voice.
    • Talking books: play the recorded human narration (DAISY audio).
    • Books with text and audio: hear the narration while each phrase is highlighted, or choose the phone's voice instead.
    • Screen reader mode: the whole book as one continuous page of plain text, so TalkBack reads straight through from chapter to chapter, and its reading controls move by heading, link, line or paragraph.

    MOVE AROUND A BOOK QUICKLY
    • Next and previous phrase, heading, page and section.
    • Go to any printed page number.
    • Table of contents, with the current chapter marked.
    • Bookmarks, and Go back after any jump.
    • Choose which heading levels to stop at.

    BOOKS FROM ONLINE LIBRARIES
    • Sugamya Pustakalaya: India's online library of accessible books for people with print disabilities. Sign in, search or browse, request a book and download it straight into AbleRead.
    • Project Gutenberg: tens of thousands of free classics.
    • Or open EPUB and zipped DAISY 2.02, DAISY 3 and eBraille books from your phone.

    ALWAYS KEEPS YOUR PLACE
    AbleRead remembers exactly where you stopped, whether you were listening or reading with TalkBack, and starts there next time.

    COMFORTABLE TO READ
    • Highlight while reading aloud, by phrase, sentence or word, in a colour you choose.
    • Reading speed from half to three times normal, and any voice on your phone.
    • eBraille books shown as print text, or as braille for a braille display.

    PRIVATE
    No ads, no tracking, no account needed. Your books, places and bookmarks stay on your phone.

    AbleRead is free, from Saksham, a non-profit organization working with persons with disabilities in India. It is also available for Windows.

    This is an early version. Please tell us what works and what doesn't: Help, Report a problem in the app.

**Graphics** (in `docs/brand/play/`)

| Asset | File | Play's requirement |
|---|---|---|
| App icon | `play-icon-512.png` | 512 × 512 PNG; Play rounds the corners itself |
| Feature graphic | `feature-graphic.png` | 1024 × 500 PNG or JPEG |
| Phone screenshots | `screenshots/phone-*.png` | 2 to 8, PNG or JPEG, 9:16 |

Upload the screenshots in this order (each 1080 × 1920):

1. `phone-1-my-books.png`: My books
2. `phone-2-reading-aloud.png`: reading Gitanjali aloud, with the phrase highlighted
3. `phone-3-contents.png`: a book's table of contents
4. `phone-4-screen-reader-mode.png`: screen reader mode
5. `phone-5-online-libraries.png`: Project Gutenberg's popular books
6. `phone-6-settings.png`: Settings

## 3. App content (Policy, App content)

**Privacy policy:** the URL above.

**App access:** *All or some functionality is restricted.* Add instructions:

    Most of the app works without signing in: open a book from the phone, or download one from Project Gutenberg (Online libraries, Project Gutenberg). Sugamya Pustakalaya downloads need a free Sugamya Pustakalaya account: Online libraries, Sugamya Pustakalaya, Sign in.

Then add a Sugamya test account's user ID and password there. **Someone at Saksham enters these in Play Console; they are not written here.**

**Ads:** No, the app doesn't contain ads.

**Content rating:** start the IARC questionnaire with the contact email above.
- Category: *Reference, News, or Educational*.
- Violence, sexuality, language, controlled substances, gambling: No to every question.
- Users interact or exchange content: No. Shares location: No. Digital purchases: No.
- "Does the app let users access unmoderated content from the internet, such as a web browser?": No. The app shows books only from the two libraries and the reader's own files.
- Expected result: 3+ / Everyone (PEGI 3, ESRB Everyone).
- **To review (23 December 2026):** these answers leave out the books offered from the two online libraries. For the Microsoft Store, IARC's help says such books count, and the answers there are Yes (see `docs/microsoft-store`, Age rating). Check what was sent to Google Play and correct it if needed.

**Target audience and content:** ages **13 to 15, 16 to 17, 18 and over**. Don't choose an age under 13: that brings in the Families policy and its extra review. Appeals to children: No.

**News app:** No. **COVID-19 tracing:** No. **Government app:** No (Saksham is a non-profit, not a government body). **Financial features:** none. **Health:** none.

**Data safety.** The app sends nothing to Saksham. It sends data only to the two libraries, when the reader uses them. Answer:

| Question | Answer |
|---|---|
| Does your app collect or share any of the required user data types? | Yes |
| Is all of the user data collected by your app encrypted in transit? | Yes |
| Do you provide a way for users to request that their data is deleted? | Yes: sign out of Sugamya, or uninstall the app; nothing is stored by Saksham |

Data types collected (none is **shared**: sending data to a service at the user's own request isn't sharing under Play's rules):

| Data type | Collected | Optional? | Processed ephemerally? | Purposes |
|---|---|---|---|---|
| Personal info: **Email address** (Sugamya sign-in, if the reader uses an email) | Yes | Optional | No (kept on the device to stay signed in) | Account management |
| Personal info: **User IDs** (Sugamya user ID) | Yes | Optional | No | Account management |
| App activity: **In-app search history** (search words sent to the libraries) | Yes | Optional | Yes | App functionality |

Everything else (location, contacts, photos, files, audio, health, financial info, device IDs, crash logs, diagnostics): **not collected**. The app log stays on the phone unless the reader chooses to paste it into a message.

## 4. Closed testing release

1. **Test and release, Testing, Closed testing**: create a track (the first is called Alpha) and **Manage track**.
2. **Testers**: create an email list, *AbleRead testers*, with the testers' Google account emails (Dipendra, Sreeja, Santosh, Prince, Pankaj and Yasser at DAISY, and anyone else). Add a feedback URL or email: info@saksham.org.
3. **Countries**: India, plus the testers' other countries (for example United States, Egypt).
4. **Create new release**: accept **Play App Signing** (Google creates and keeps the app signing key). Upload `AbleRead-0.13.0.aab`.
5. **Release name**: 0.13.0. **Release notes**:

        <en-IN>
        First release on Google Play. Reader is now AbleRead, with a new logo. Read DAISY, EPUB and eBraille books by voice, with TalkBack, or in screen reader mode; download from Sugamya Pustakalaya and Project Gutenberg.
        </en-IN>

6. **Review release**, then **Start rollout to Closed testing**. Google reviews it, usually within a few days for a new app.
7. When it is approved, copy the **Join on Android** link from the Testers tab and send it to the testers. They open it with the Google account on the list, accept, and install from Play.

**Testers who installed the APK by hand:** the Play app is a separate app (new app ID), so they install it from Play, sign in to Sugamya again and re-add their books. They can then uninstall the old "AbleRead" (Reader) APK.

## 5. Later: production

- Organization accounts may go to production without the 12-tester, 14-day closed test that new personal accounts need.
- Before production: the AbleRead name check (trademark) asked for on 1 December should be cleared, and the closed test feedback addressed.
- In Play Console: **Production, Create new release**, promote the tested release, choose countries, roll out.

## Each new version

1. Raise `version:` in `apps/mobile/pubspec.yaml` (the number after `+` must go up every upload).
2. `cd apps/mobile`, then `flutter build appbundle --release --dart-define-from-file=../../config.local.json`.
3. The bundle is `apps/mobile/build/app/outputs/bundle/release/app-release.aab`. Rename it `AbleRead-<version>.aab` and upload it to the track.
