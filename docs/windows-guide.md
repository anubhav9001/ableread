# Getting started on Windows

AbleRead works on 64-bit Windows 10 and 11, with NVDA, JAWS, Narrator or no screen reader.

## Install

1. Run `AbleRead-Setup-<version>.exe` from the link you were sent.
2. If Windows says it protected your PC, choose **More info**, then **Run anyway**.
3. Follow the installer. It installs for your account only, so no administrator rights are needed, and adds AbleRead to the Start menu and the desktop.

To uninstall, use **Settings → Apps → Installed apps → AbleRead**.

## Add books

With no books yet, the window shows **Start reading** with three choices, and the keyboard on the first: **Open a book on this computer**, **Find a book in an online library**, and **Try a sample book** (a short book with text and recorded audio, to try AbleRead out). The arrow keys move between them and do not leave them; Shift+Tab goes to the toolbar, and Alt or F10 to the menu bar.

- **My books** (Ctrl+B) lists every book you have opened or downloaded, most recently read first. It opens by itself when you start AbleRead, once you have books. Choose a book to carry on reading. See [Find and organise your books](#find-and-organise-your-books).
- **Open book** (Ctrl+O) opens an EPUB, a zipped DAISY book, or the `ncc.html` or `.opf` file of an unzipped DAISY folder.
- **Online libraries** (Ctrl+L) has a **Library** choice at the top:
  - **Sugamya Pustakalaya:** search by title or author, or browse categories, school books by grade, popular books and the latest books, and read each book's details. To download, choose **Sign in** and use your Sugamya Pustakalaya user ID or email and password. On a book in a DAISY or EPUB format, choose **Ask for this book**. The library prepares it, which can take a few hours, and lets you know by email or SMS. Then open **My download requests**, choose the book, and AbleRead downloads it into My books and opens it. Download links last 7 days. AbleRead keeps your password encrypted on your PC, for your Windows user only.
  - **Project Gutenberg:** search or browse free classics, then download and open a book.
  - **Cancel download**, under the progress bar, stops a download from either library.

  Each list of books, categories or grades is one Tab stop: use Up and Down Arrow to move through it (Page Up and Page Down by 10, Home and End for the first and last) and Enter to choose. Tab goes on to **More results**. In the search box, Enter searches. AbleRead remembers which library you used last.

**Close book** (Ctrl+W, or File → Close book) closes the book you are reading and goes back to My books. Your place is kept, so opening it again carries on where you stopped.

Removing a book you downloaded deletes its file. Removing a book you opened from elsewhere only takes it off the list.


## Find and organise your books

**My books** opens with the keyboard on the first book. The **Search, sort and filter** button, above the books (Shift+Tab from the list), opens these; pressing it again, or Escape, closes them:

- **Search My books:** type part of a title or an author's name. When you stop typing, AbleRead says how many books match, for example "3 of 40 books shown". Down arrow goes from the search box to the books.
- **Sort by:** last read, title, author or date added.
- **Format**, **Source** and **Finished:** show only books in one format (EPUB, DAISY 2.02, DAISY 3, eBraille), from one place (Sugamya Pustakalaya, Project Gutenberg, or from this computer), or only finished or unfinished books. A book is marked finished when reading reaches its end.
- **Tag:** show only the books with one of your tags.
- **Show as:** a list, or a grid with covers.

The book you read last is under **Continue reading**, above the others, until you finish it. It is shown only there: the rest are under **Other books**. When you search or filter, every match is in one list.

The books in the list are one Tab stop. Up and Down arrow move between them (in the grid, Left and Right too), Home and End go to the first and last, typing the first letters of a title goes to it, and Enter opens a book. The arrow keys stay in the list: Alt or F10 goes to the menu bar, and Shift+Tab to the filter button and the toolbar. After the books come buttons for the book you are on:

- **Book details** (Alt+Enter): title, author, narrator, language, format, whether it has text, audio or both, publisher, where it came from, when you added it and last read it, your tags, and what the book says about its accessibility.
- **Tags:** your own shelves, for example "Class 12" or "Hindi". Tick the tags the book has, or type new ones separated by commas, then **Save**.
- **Mark as finished** or **Mark as not finished**.
- **Remove** (Delete): takes the book off My books. A book AbleRead downloaded is deleted too; a book you opened from your computer stays where it is.

AbleRead remembers your search, sort, filters and view for next time.
## The window

AbleRead opens at **My books**. Opening a book puts the book in its place; **My books** (Ctrl+B) comes back to the list with the book still open, and Escape or **Back to the book** returns to it. If the book is being read aloud, it goes on, and the player stays at the bottom.

In a book:

1. A toolbar: My books, Contents, Bookmarks, Highlights, Display and Settings. Settings can hide the labels. The toolbar is one Tab stop: use Left and Right to move between its buttons, and Home and End for the first and last. (In My books it has My books, Open book, Online libraries, Settings and Help.)
2. The table of contents, under the heading Contents. It is a tree: one Tab stop, then Up and Down to move, Right and Left to open and close a part, Home and End, a letter to jump to an entry starting with it, and Enter to go there. The entry you are reading is marked as current.
3. Where you are: the heading and page.
4. The book text.
5. The player:
   - **Place in the book**, a slider. The arrow keys move by page in a book with recorded pages, and by 1 percent in other books. It says, for example, "38 percent, page 38 of 101".
   - The reading controls: Previous heading, Previous phrase, Play, Next phrase, Next heading and Go to page. One Tab stop, starting on Play.
   - **Speed.**
   - Two checkboxes: **Windows voice instead of narration** and **Screen reader mode**.

Every command is also in the menu bar. Press Alt or F10 to reach it, or Alt with a menu's underlined letter (Alt+F for File) to open that menu. Use the arrow keys to move; Tab stays in the menu. Escape goes back one step: from a submenu to its menu, from a menu to the menu bar, then back to where you were. Press F1 for the full list, or see [keyboard shortcuts](keyboard-shortcuts.md).

## Settings

Press Ctrl+Comma, choose **Settings** in the toolbar, or **File → Settings**. Settings has five tabs: **General**, **Reading aloud**, **Display**, **Navigation** and **Screen reader**. The tabs are one Tab stop: use the arrow keys to move between them, and the tab's settings show straight away. In Display, sample text at the top shows your choices. Ctrl+Tab and Ctrl+Shift+Tab go to the next or previous tab from anywhere in Settings. Changes take effect straight away, and AbleRead remembers them:

- **Reading speed:** half speed to three times normal. Ctrl+] and Ctrl+[ change it too.
- **Voice:** the Windows voice used to read aloud books without narration (and others, with **Windows voice instead of narration**), or Automatic to match the book's language.

  With Automatic, each passage is read in its own language: a Hindi paragraph in an English book by a Hindi voice, if Windows has one. AbleRead tells you when a passage's language has no Windows voice. To add one, go to Windows Settings, Time and language, Language and region, Add a language, with Speech ticked. Where am I? (Ctrl+I) shows the language being read.

  Books in Urdu, Arabic, Persian, Hebrew and other right-to-left languages are shown right to left, paragraph by paragraph. To hear them read aloud, add the language with Speech in Windows Settings, Time and language.
- **Skip back and Skip forward move recorded audio by:** 5, 10, 15, 30 or 60 seconds.
- **What is read aloud:** page numbers; footnotes and note references; sidebars and producer's notes; picture descriptions. Turn any of them off to leave them out, in the Windows voice and, where the book marks them, in its recorded narration.
- **Heading depth:** which headings next and previous heading stop at: all levels, level 1 only, or levels 1 to 2 up to 1 to 6. Also in the **Navigate** menu.
- **Table of contents:** how many levels of the contents are shown open. You can still open any part with the Right arrow.
- **Open the last book read when AbleRead starts:** instead of My books, AbleRead opens the book you read last, at your place. If you closed AbleRead while in My books, it starts there.
- **Use the Windows text box (screen reader mode):** on by default. The book text is a native Windows text box, which screen readers read fastest. Turn it off only if it causes a problem.
- **Swipe gestures on the book text:** on by default. See [Touch screen and touchpad](#touch-screen-and-touchpad). **Swipe left or right moves by** chooses phrase, page or heading.
- **App language** (General): the language of AbleRead's menus and window. Same as Windows, or a language chosen from the list.
- **Show text on toolbar buttons:** the toolbar shows icons only unless this is on. Screen readers read each button's name either way.
- **Screen reader mode.**

**Help → User guide** opens the help document for the app as a book; it is not listed in My books. **Help → Report a problem** opens the form for reporting a bug, and **Help → About AbleRead** shows the version.

## Read and listen

What the book has decides how it is read:

| The book has | What happens |
|---|---|
| Text only | Shows the text. Play reads it aloud with the Windows voice. |
| Audio only | Plays the recorded narration. |
| Text and audio | Plays the narration and highlights each phrase as it is read. |

In a book with text and audio, the **Windows voice instead of narration** checkbox in the player (also in the **Reading** menu, Ctrl+Shift+V) has the Windows voice read the text instead. Turn it off to go back to the narration. AbleRead remembers it for each book. It is not available in other books.

Ctrl+Space plays or pauses. Alt with the arrow keys moves by phrase (Left and Right) or by heading (Up and Down). Ctrl+Page Down and Ctrl+Page Up move to the next or previous section of the table of contents at the same level, skipping its sub-sections (chapter to chapter, say), while Alt+Down and Alt+Up stop at every heading.

The **Playback** menu also has:

- **Skip back** and **Skip forward** (Alt+Shift+Left and Alt+Shift+Right): move recorded narration back or forward by the seconds chosen in Settings.
- **Go to time or percentage** (Ctrl+Shift+G): type 50 for halfway, or a time such as 1:30:00 in a book with recorded narration.
- **Step out of table, list or note** (Ctrl+Shift+E): goes to what follows it.
- **Read selected text** (Ctrl+Shift+Space): reads only the text you have selected.
- **Sleep timer** (Ctrl+Shift+S): stops reading after the time you choose. Where am I? (Ctrl+I) shows the time left.

### Touch screen and touchpad

On a touch screen or a precision touchpad you can move through the book by swiping on its text:

| Gesture | What it does |
|---|---|
| Swipe left / right (two fingers on a touchpad) | Next / previous phrase (or page or heading, as chosen in Settings) |
| Swipe left / right with two fingers (touch screen) | Next / previous heading |
| Tap with two fingers (touch screen) | Play or pause |

Scrolling up and down works as usual. In a right-to-left book (Urdu, Arabic), swipe right to move on. The gestures are off while Narrator runs, because Narrator has its own touch gestures. Turn them off in Settings, under **Navigation**.

## Reading with NVDA or JAWS

The book text is an ordinary web page, so browse mode works as usual: arrow keys, H for headings, and say all.

AbleRead follows your screen reader and remembers the paragraph you reached. When you come back to the book:

- Opening the book puts focus straight on that paragraph, and tabbing into the text, or pressing Ctrl+E, lands there too.
- Ctrl+Space starts reading aloud from there.
- Ctrl+I (Where am I?) shows the heading, page, time, how the book is read and the speed.

Stepping by phrase or heading with the keyboard moves your screen reader into the text to read the new phrase. Shift+Tab or the menu bar gets you back to the toolbar, and Tab goes on to the player.

## Screen reader mode

In screen reader mode the book is shown as plain text in a text box you can read but not change. The box holds the part of the book around your cursor and moves along with you as you read, so screen readers stay quick. Your screen reader's cursor is your reading position. Read with the arrow keys, Ctrl+arrows and say all, and AbleRead remembers exactly where the cursor is, down to the character, even after you open another book or close the app. When you open the book again, focus goes straight to that spot.

Reading line by line with the arrow keys goes straight on through the whole book. Say all may stop after a few pages; press it again to carry on.

Turn it on or off with Ctrl+Shift+R, the **Screen reader mode** checkbox in the player, or **View → Screen reader mode**. AbleRead remembers the choice. NVDA switches to focus mode by itself when you reach the text box, so the arrow keys and say all read straight away.

In the text box, single keys move the cursor through the book's structure. Shift with the key goes backwards.

| Key | Moves to |
|---|---|
| H | Next heading |
| 1 to 6 | Next heading at that level |
| P | Next printed page |
| K | Next link (Enter or Space follows a link inside the book) |
| M | Next equation. Equations (maths) are read in words, in English or Hindi to match the book, for example "x equals the fraction with numerator negative b plus or minus …"; an equation on a line of its own starts with "Equation:". Enter on an equation opens it on its own, with its words, read with the arrow keys, and the equation as drawn, which Tab goes to and NVDA and JAWS can explore. Escape comes back |
| T | Next table. A line gives its size, each row is a line with cells divided by a bar and each cell starting with its column heading ("Date: 260 B.C. \| Name: Battle of Mylae"), and End of table follows. Enter on a table opens it as a real table: move from cell to cell with the arrow keys (each cell is linked to its column and row headings, so your screen reader names the column as you move across; a first row of headings counts even when the book doesn't mark it as one), with no need to change your screen reader's mode; Home and End go to the ends of a row, Ctrl+Home and Ctrl+End to the first and last cells. Escape comes back |
| L / I | Next list / list item |
| G / F / S | Next image / figure / separator |
| ] / [ | Next / previous section (a part or chapter file of the book) |
| = | Says how far through the book you are, and the page |

These keys search the whole book, not just the chapter in the text box.

Ctrl+Space plays from the cursor, H and Shift+H move by heading (Alt+Up and Alt+Down are left to your screen reader here, so add-ons such as sentenceNav can use them for sentences), the table of contents moves the cursor to the chapter and marks the chapter you are in, and while AbleRead reads aloud the cursor follows the voice.

Screen reader mode uses a native Windows text box, like other Windows reading apps, so NVDA, JAWS and Narrator respond straight away and the whole book is in one box: say all and Narrator's read-all go on to the end. If Narrator's scan mode is on, it catches the arrow keys; press Caps Lock+Space to turn scan mode off in the book text. To use the earlier text box instead, turn off **Use the Windows text box** in Settings, under Screen reader.
