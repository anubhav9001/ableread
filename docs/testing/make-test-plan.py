"""AbleRead 0.15.1 test plan and test cases workbook."""
import sys
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Protection, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.table import Table, TableStyleInfo
from openpyxl.formatting.rule import FormulaRule
from openpyxl.workbook.defined_name import DefinedName

OUT = sys.argv[1]
# Sheet protection stops the test text being changed by mistake; it isn't a secret.
PROTECT_PASSWORD = 'ableread'
F = 'Arial'
H1 = Font(name=F, size=16, bold=True, color='17306B')
H2 = Font(name=F, size=12, bold=True, color='17306B')
B = Font(name=F, size=11, bold=True)
N = Font(name=F, size=11)
HEAD = Font(name=F, size=11, bold=True, color='FFFFFF')
NAVY = PatternFill('solid', fgColor='17306B')
FILL = PatternFill('solid', fgColor='FFF2CC')  # cells testers fill in
NEW = PatternFill('solid', fgColor='E2EFDA')
WRAP = Alignment(wrap_text=True, vertical='top')
thin = Side(style='thin', color='BFBFBF')
BOX = Border(left=thin, right=thin, top=thin, bottom=thin)

RESULTS = ['Pass', 'Fail', 'Partly works', 'Blocked', 'Not tested', 'Not applicable']

wb = Workbook()

# ---------------------------------------------------------------- Test plan
ws = wb.active
ws.title = 'Test plan'
ws.sheet_properties.tabColor = '17306B'
ws.column_dimensions['A'].width = 28
ws.column_dimensions['B'].width = 100
rows = [
    ('h1', 'AbleRead 0.15.1: test plan'),
    ('p', 'Prepared by', 'Anubhav Mitra, Saksham'),
    ('p', 'Version under test', 'AbleRead 0.15.1 (Android build 34), released 21 December 2026'),
    ('p', 'Please return by', 'Monday 28 December 2026, or tell us if you need longer'),
    ('h2', '1. Purpose'),
    ('p', 'Why we test', 'This version fixes the problems you reported in 0.15.0 (the RT rows: please check each one first), and adds search, sort, filters, tags, book details and covers to My books (the MB rows). 0.15.0 added swipe gestures for moving through a book (Android, and Windows touch screens and touchpads), actions on the Play button for TalkBack, and an App language setting, ready for translations. Almost every piece of text in both apps was changed to make translation possible, so we need to know that every screen, button and message still reads correctly. We have not yet received results for 0.14.0 or 0.14.1, so this plan includes all their test cases too: right-to-left languages, reading-aloud controls, highlights and notes, answers in exercises, the Start reading screen, fewer Tab stops in online libraries, Settings in tabs, and the grouped menus on Android.'),
    ('h2', '2. What to test'),
    ('p', 'In scope', 'Installing over your version; swipe gestures and TalkBack actions; App language and the text of every screen; the 0.14.1 changes (Start reading, online libraries, Settings tabs, Android menus and Settings); right-to-left languages; sleep timer, skip by seconds, go to a time and what is read aloud; a voice for each language; listening with the screen off (Android); highlights and notes; answering exercises; getting books; the reading modes; reading aloud; every navigation command; table of contents, bookmarks, Go back; screen reader mode on Windows; reading with TalkBack on Android; settings and display; eBraille; help and the app log.'),
    ('p', 'If you have little time', 'Do these first, in this order: INS (install), RT (the fixes for your reports), MB (My books), then TX (the text of every screen), GS (gestures), ST, OL and SE (0.14.1 changes), then the other green High rows. A short report on a few test cases is much more useful to us than none.'),
    ('p', 'Most important this time', 'Test cases marked "Yes" in the column "New since 0.12.1" (green rows): everything new or changed in 0.13.0 to 0.15.1. If you already tested a green row in 0.15.0 and it passed, you don\'t need to test it again: mark it Pass and write "passed in 0.15.0".'),
    ('p', 'Not in scope', 'Other app languages: none is translated yet, so App language offers only English for now. Tactile graphics in eBraille PDFs and searching Sugamya by language: known limits, listed in the release notes.'),
    ('h2', '3. What you need'),
    ('p', 'Devices', 'A Windows 10 or 11 PC (64-bit), a Windows PC with an ARM processor if you have one, and/or an Android phone with Android 7 or later. You don\'t need all of them: test what you have.'),
    ('p', 'Files', 'From Reader tester builds / 0.15.1 (Saksham OneDrive) or Reader experimental app / 0.15.1 (DAISY SharePoint): AbleRead-Setup-0.15.1.exe (Windows), AbleRead-Setup-0.15.1-arm64.exe (Windows on ARM), AbleRead-0.15.1.apk (Android). Sample books are in the Sample books folder. For gestures: a phone, or a Windows PC with a touch screen or precision touchpad.'),
    ('p', 'Screen readers', 'NVDA (with and without the SentenceNav add-on if you use it), JAWS or Narrator on Windows; TalkBack on Android. Note which one you used on the "Tester details" sheet.'),
    ('p', 'Books', 'The sample books in the Sample books folder (Exercises, Languages and Structures samples, and an Urdu or Arabic book if you have one), at least one EPUB with headings and page numbers, one DAISY book (a Sugamya DAISY book is ideal), and if you can, an eBraille book and a book with recorded narration. Sugamya Pustakalaya books work well: for example The Making of Modern South Africa has page numbers.'),
    ('h2', '4. How to fill in this workbook'),
    ('p', 'Step 1', 'Fill in the "Tester details" sheet: the yellow cells in column B.'),
    ('p', 'Step 2', 'Go to the "Test cases" sheet. Each row is one test. Read the columns Preconditions, Steps and Expected result, then do the steps.'),
    ('p', 'Step 3', 'In column "Result", choose one: Pass, Fail, Partly works, Blocked (couldn\'t try it because something else failed), Not tested, or Not applicable (for example an Android test when you only have Windows). The cell has a list: press Alt+Down Arrow to open it.'),
    ('p', 'Step 4', 'For anything that isn\'t Pass, write what happened in "What happened". If something went wrong, put the time in "Time (for the log)", so we can find that moment in the app log.'),
    ('p', 'Step 5', 'Found a problem that no test case covers, or something extra while doing a test? Write it on the "New bugs" sheet: one row per problem, with the steps, what happened and what you expected. If it came up during a test case, put that test\'s ID (for example SR-06) in "Found during test".'),
    ('p', 'Step 6', 'The "Summary" sheet counts your results and new bugs as you go. You don\'t need to fill it in.'),
    ('p', 'Step 7', 'Reply to the tester mail with this workbook and the app log attached. Windows: Help, Open log folder, attach reader.log (and reader.old.log if there is one). Android: Help, Copy the app log, then paste it into the mail.'),
    ('p', 'Yellow cells', 'Only the yellow cells are for you to fill in. Everything else (the test cases themselves, the green rows, this plan and the summary) is locked so it can\'t be changed by mistake. You can still move to and read every cell with your screen reader; if you try to type in a locked cell, Excel says the cell is protected.'),
    ('p', 'Green rows', 'New or changed since 0.12.1 (in 0.13.0 to 0.15.1). Please test these first. They are locked like the rest of the test text; only their yellow cells are for you.'),
    ('p', 'Screen reader tip', 'In Excel, each sheet\'s first row holds the column names, and the test cases and new bugs are Excel tables, so NVDA and JAWS read the column name as you move across a row. Ctrl+Home goes to the top; Ctrl+Down Arrow goes to the last row; Ctrl+Page Down and Ctrl+Page Up move between sheets. Every cell can be read with the arrow keys, locked or not.'),
    ('h2', '5. Example of a filled-in row'),
    ('p', 'Test case', 'SR-08: Next page in screen reader mode, paused'),
    ('p', 'Result', 'Fail'),
    ('p', 'What happened', 'Pressed Alt+Page Down on page 41. AbleRead said "Page 42, the hills were...", but NVDA read current line as "the river..." which is two lines further on.'),
    ('p', 'Time (for the log)', '10:42'),
    ('p', 'Notes', 'Book: Inner Engineering, Sugamya DAISY. Happens every time.'),
    ('h2', '6. Priority and when testing is done'),
    ('p', 'High', 'Must work for the app to be usable, or new in this version. Please test all of these.'),
    ('p', 'Medium', 'Important everyday features. Test as many as you can.'),
    ('p', 'Low', 'Nice to check if you have time.'),
    ('p', 'Done when', 'Every High test has a result, and anything that failed is described with a time and the app log attached.'),
    ('h2', '7. Contact'),
    ('p', 'Questions', 'Reply to the tester mail, or use Help, Report a problem in the app.'),
]
r = 1
for row in rows:
    kind = row[0]
    if kind == 'h1':
        ws.cell(r, 1, row[1]).font = H1
        r += 2
        continue
    if kind == 'h2':
        r += 1 if r > 3 else 0
        ws.cell(r, 1, row[1]).font = H2
        r += 1
        continue
    a = ws.cell(r, 1, row[1]); a.font = B; a.alignment = WRAP
    b = ws.cell(r, 2, row[2]); b.font = N; b.alignment = WRAP
    if row[1] == 'Yellow cells':
        b.fill = FILL
    if row[1] == 'Green rows':
        b.fill = NEW
    r += 1

# ---------------------------------------------------------------- Tester details
td = wb.create_sheet('Tester details')
td.column_dimensions['A'].width = 42
td.column_dimensions['B'].width = 60
td.column_dimensions['C'].width = 52
for c, h in enumerate(['Question', 'Your answer', 'Example'], 1):
    x = td.cell(1, c, h); x.font = HEAD; x.fill = NAVY
details = [
    ('Your name', '', 'Dipendra Manocha'),
    ('Date you tested', '', '8 December 2026'),
    ('Device and model', '', 'Surface Pro 7, ARM processor'),
    ('Windows or Android version', '', 'Windows 11 24H2'),
    ('AbleRead file you installed', '', 'AbleRead-Setup-0.15.1-arm64.exe'),
    ('Version shown in Help, About AbleRead (Android: bottom of My books)', '', '0.15.1'),
    ('Version you installed over', '', 'AbleRead 0.14.1'),
    ('Screen reader and version', '', 'NVDA 2026.3.2'),
    ('Screen reader add-ons', '', 'SentenceNav'),
    ('Braille display, if any', '', 'Orbit Reader 20'),
    ('"Use the Windows text box" in Settings: on or off', '', 'On (the default)'),
    ('Books you tested with (title and format)', '', 'Inner Engineering (Sugamya DAISY); Gitanjali (EPUB)'),
    ('Anything else we should know', '', 'Mostly read with NVDA say all, mixed with reading aloud'),
]
for i, (q, a, e) in enumerate(details, 2):
    td.cell(i, 1, q).font = B
    x = td.cell(i, 2, a); x.font = N; x.fill = FILL; x.border = BOX
    td.cell(i, 3, e).font = Font(name=F, size=11, italic=True, color='595959')
    for c in (1, 2, 3):
        td.cell(i, c).alignment = WRAP
td.freeze_panes = 'A2'

# ---------------------------------------------------------------- Test cases
W, A, BOTH = 'Windows', 'Android', 'Windows and Android'
cases = []
def tc(id_, area, platform, mode, prio, new, pre, steps, expected):
    cases.append((id_, area, platform, mode, prio, 'Yes' if new else 'No', pre, steps, expected))

# Install and the new name
tc('INS-01', 'Install and new name', W, 'Any', 'High', True, 'AbleRead 0.14.1, or Reader 0.12.1 or earlier, installed and closed.',
   '1. Run AbleRead-Setup-0.15.1.exe (on an ARM PC, AbleRead-Setup-0.15.1-arm64.exe).\n2. If Windows warns, choose More info, then Run anyway.\n3. Wait for it to finish.',
   'Installs without asking for administrator rights. The Start menu and desktop shortcuts are called AbleRead. The old Reader shortcuts are gone.')
tc('INS-02', 'Install and new name', W, 'Any', 'High', True, 'INS-01 done.',
   '1. Open AbleRead from the Start menu.\n2. Listen to the window title.\n3. Open Help, About AbleRead.',
   'The window is called AbleRead (with the book title when a book is open). About says "AbleRead version 0.15.1".')
tc('INS-03', 'Install and new name', W, 'Any', 'High', True, 'INS-01 done.',
   '1. Open My books (Ctrl+B).\n2. Open a book you were reading before.\n3. Open Bookmarks (Ctrl+Shift+B).',
   'All your books are listed. The book opens at the place you left it. Your bookmarks are still there.')
tc('INS-04', 'Install and new name', W, 'Any', 'Medium', True, 'You were signed in to Sugamya Pustakalaya in Reader.',
   '1. Open Online libraries (Ctrl+L) and choose Sugamya Pustakalaya.',
   'You are still signed in; no password is asked for.')
tc('INS-05', 'Install and new name', W, 'Any', 'Medium', True, 'INS-01 done.',
   '1. Open Windows Settings, Apps, Installed apps.\n2. Search for AbleRead, then for Reader.',
   'One entry, "AbleRead 0.15.1". No separate Reader entry.')
tc('INS-06', 'Install and new name', A, 'Any', 'High', True, 'Reader installed on the phone.',
   '1. Open AbleRead-0.15.1.apk and install it.\n2. If Play Protect warns, choose More details, then Install anyway.\n3. Find the app on the home screen or in the app list.',
   'It installs over Reader (no second app). It is called AbleRead. Your books and places are kept.')
tc('INS-07', 'Install and new name', A, 'Any', 'High', True, 'INS-06 done.',
   '1. Open AbleRead.\n2. Go to the bottom of My books.',
   'The version shown is 0.15.1.')
tc('INS-08', 'Install and new name', BOTH, 'Any', 'Low', True, 'A sighted helper, if available.',
   '1. Ask a sighted helper to look at the app icon on the desktop, taskbar or home screen.',
   'The icon is a dark blue square with a white open book shaped like the letter A, braille dots, print lines, an amber dot and sound waves.')

# Getting books
tc('BK-01', 'Getting books', BOTH, 'Any', 'High', False, 'An EPUB file on your device.',
   'Windows: Open book (Ctrl+O). Android: Add book. Choose the EPUB.',
   'The book opens, and AbleRead says its title and the reading mode.')
tc('BK-02', 'Getting books', BOTH, 'Any', 'High', False, 'A zipped DAISY 2.02 or DAISY 3 book on your device.',
   'Open the DAISY zip file as in BK-01.',
   'The book opens. A book with recorded narration offers Audio and Text and audio modes.')
tc('BK-03', 'Getting books', BOTH, 'Any', 'Medium', False, 'Internet connection.',
   '1. Online libraries (Ctrl+L), choose Project Gutenberg.\n2. Search for a title, for example Gitanjali.\n3. Choose a book, then Download and open.',
   'Search results are read clearly. The book downloads, appears in My books and opens.')
tc('BK-04', 'Getting books', BOTH, 'Any', 'High', False, 'A Sugamya Pustakalaya account.',
   '1. Online libraries, choose Sugamya Pustakalaya.\n2. Sign in.\n3. Search by title or author, and open a book\'s details.',
   'Sign-in works. Results and book details are read clearly.')
tc('BK-05', 'Getting books', BOTH, 'Any', 'High', False, 'BK-04 done.',
   '1. On a book in DAISY or EPUB format, choose Ask for this book.\n2. Later (it can take hours), open My download requests and choose the book.',
   'The request is accepted. When ready, the book downloads with progress announced, appears in My books and opens.')
tc('BK-06', 'Getting books', BOTH, 'Any', 'Medium', False, 'At least two books in My books.',
   '1. Open My books.\n2. Find a book and remove it (Android: More options, Remove from phone).',
   'The book is removed; the others stay.')
tc('MB-01', 'My books: find and organise', BOTH, 'Any', 'High', True, 'Five or more books in My books, from more than one place.',
   '1. Open My books.\n2. Type part of a title or author in Search My books, and stop typing.\n3. Clear the search.',
   'After you stop typing, the screen reader says how many books match ("2 of 8 books shown"). Only matching books are listed. Clearing shows them all again.')
tc('MB-02', 'My books: find and organise', BOTH, 'Any', 'High', True, 'MB-01 done.',
   '1. Sort by title, then author, then date added, then last read (Android: Sort and filter).\n2. Filter by a format, then a source, then Finished.\n3. Clear the filters.',
   'The order changes each time. Each filter shows only the matching books, and the number shown is said. All books come back.')
tc('MB-03', 'My books: find and organise', BOTH, 'Any', 'High', True, 'MB-01 done.',
   '1. On a book, choose Tags (Android: More options, Tags).\n2. Type two new tags separated by a comma, and Save.\n3. Give a second book one of those tags.\n4. Filter by that tag.',
   'The tags are saved and read in the book\'s line. The Tag filter lists them, and shows just the two books.')
tc('MB-04', 'My books: find and organise', BOTH, 'Any', 'Medium', True, 'MB-01 done.',
   '1. On a book, choose Book details (Windows: Alt+Enter; Android: More options, Book details).\n2. Read every line, then close it.',
   'Title, author, language, format, source, dates, tags, finished, and the book\'s accessibility information (or that it has none) are read clearly. Focus returns to the same book.')
tc('MB-05', 'My books: find and organise', BOTH, 'Any', 'Medium', True, 'A short book, such as the sample book.',
   '1. Read the book aloud to its end.\n2. Open My books.\n3. On another book, choose Mark as finished, then Mark as not finished.',
   'The book read to the end says "finished". Marking another book finished and not finished is said, and the focus stays where it was.')
tc('MB-06', 'My books: find and organise', W, 'Text', 'High', True, 'MB-01 done. NVDA, JAWS or Narrator.',
   '1. In My books, Tab from the search box through the fields to the books.\n2. Use Up, Down, Home and End.\n3. Tab once more.',
   'The books are one Tab stop. Arrow keys move book by book, reading each title and details. The next Tab goes to Book details, Tags, Mark as finished and Remove, which act on the book you were on.')
tc('MB-07', 'My books: find and organise', BOTH, 'Display', 'Medium', True, 'Books with covers (for example EPUB books from a publisher).',
   '1. Choose Show as grid with covers.\n2. Move through the grid, open a book, and come back.\n3. Close and open AbleRead again.',
   'Covers show where the book has one; others show their format. Screen readers still read each book\'s title and details. The grid view, search, sort and filters are remembered.')
tc('BK-07', 'Getting books', BOTH, 'Any', 'Medium', False, 'A book open, part way through.',
   '1. Close the book (Windows: Ctrl+W; Android: More reading options, Close book).\n2. Open it again from My books.',
   'You return to My books. The book reopens at the same place.')

# Reading modes and reading aloud
tc('MD-01', 'Reading modes', BOTH, 'Text', 'High', False, 'A text book (EPUB) open.',
   '1. Choose Text mode (Windows: Ctrl+1).\n2. Play (Windows: Ctrl+Space).\n3. Pause after a few sentences.',
   'The device voice reads from your place. It pauses straight away.')
tc('MD-02', 'Reading modes', BOTH, 'Audio', 'High', False, 'A DAISY book with recorded narration open.',
   '1. Choose Audio mode (Windows: Ctrl+2).\n2. Play, then pause.',
   'The recorded narration plays. The text is hidden.')
tc('MD-03', 'Reading modes', BOTH, 'Text and audio', 'High', False, 'A DAISY book with recorded narration open.',
   '1. Choose Text and audio (Windows: Ctrl+3; Android: Both).\n2. Play.',
   'The narration plays and the phrase being read is highlighted in the text.')
tc('MD-04', 'Reading modes', BOTH, 'Any', 'Low', False, 'A book with text only (no narration).',
   'Try to choose Audio or Text and audio mode.',
   'A mode the book can\'t support is dimmed, or AbleRead says why it isn\'t available.')
tc('MD-05', 'Reading modes', BOTH, 'Text', 'Medium', False, 'Reading aloud.',
   'Windows: Faster (Ctrl+]) and Slower (Ctrl+[). Android: Settings, Reading speed.',
   'The speed changes, and the new speed is announced (Windows).')

# Navigation in Text mode
tc('NV-01', 'Navigation (Text mode)', BOTH, 'Text', 'High', False, 'A book open in Text mode, paused.',
   'Next and previous phrase (Windows: Alt+Right, Alt+Left; Android: the Next phrase and Previous phrase buttons).',
   'Each press moves one phrase and reads it.')
tc('NV-02', 'Navigation (Text mode)', BOTH, 'Text', 'High', False, 'A book with headings open in Text mode.',
   'Next and previous heading (Windows: Alt+Shift+Down, Alt+Shift+Up, or Alt+Down, Alt+Up without SentenceNav; Android: the heading buttons).',
   'Each press moves to the next or previous heading and reads it. At the end it says "No next heading".')
tc('NV-03', 'Navigation (Text mode)', BOTH, 'Text', 'High', False, 'A book with page numbers open.',
   'Next and previous page (Windows: Alt+Page Down, Alt+Page Up; Android: More reading options).',
   'Each press moves one printed page and says the page number.')
tc('NV-04', 'Navigation (Text mode)', BOTH, 'Text', 'High', False, 'A book with a table of contents open.',
   'Next and previous section (Windows: Ctrl+Page Down, Ctrl+Page Up; Android: More reading options).',
   'Moves to the next section at the same level of the contents, skipping sub-sections, and says its name.')
tc('NV-05', 'Navigation (Text mode)', BOTH, 'Text', 'High', False, 'A book with page numbers open.',
   '1. Go to page (Windows: Ctrl+G).\n2. Type a page number and press Enter.',
   'You arrive at that page and hear its first words. A page that doesn\'t exist says "Page ... not found".')
tc('NV-06', 'Navigation (Text mode)', BOTH, 'Text', 'High', False, 'A book with a table of contents open.',
   '1. Table of contents (Windows: Ctrl+T; Android: Contents).\n2. Move with Up and Down; Right and Left open and close parts; a letter jumps to an entry.\n3. Press Enter on an entry.',
   'The current entry is marked. Enter goes to that place in the book and puts you in the text there.')
tc('NV-07', 'Navigation (Text mode)', BOTH, 'Text', 'Medium', False, 'A book with several heading levels.',
   '1. Set Heading depth to level 1 only (Settings, or Navigate menu on Windows).\n2. Use Next heading.',
   'Next heading stops only at level 1 headings (chapters).')
tc('NV-08', 'Navigation (Text mode)', BOTH, 'Text', 'Medium', False, 'A book open.',
   '1. Jump somewhere (Go to page, the contents, or a link).\n2. Go back (Windows: Backspace in the text).\n3. Go forward (Windows: Shift+Backspace).',
   'Go back returns to where you were before the jump; Go forward returns to the jump.')
tc('NV-09', 'Navigation (Text mode)', BOTH, 'Text', 'High', False, 'A book open.',
   '1. Add bookmark (Windows: Ctrl+D), keep or change the suggested name.\n2. Move elsewhere.\n3. Bookmarks (Windows: Ctrl+Shift+B), choose the bookmark.',
   'The bookmark is saved with a name. Choosing it returns to that exact place.')
tc('NV-10', 'Navigation (Text mode)', BOTH, 'Any', 'Medium', False, 'A book open.',
   'Where am I (Windows: Ctrl+I) and Book information (Windows: Ctrl+Shift+I).',
   'Where am I gives the contents entry, heading, page and how far through the book. Book information gives title, author, format and more.')
tc('NV-11', 'Navigation (Text mode)', BOTH, 'Text', 'High', False, 'Reading aloud in Text mode.',
   'While the voice reads, use next phrase, next heading, next page, next section and Go to page.',
   'Each command moves the voice to the new place, every time, without stopping.')
tc('NV-12', 'Navigation (Text mode)', BOTH, 'Text', 'High', True, 'A book open.',
   '1. Select a few words, then Add highlight or note (Windows: Ctrl+H; Android: More reading options). Choose a colour and type a note.\n2. With nothing selected, Add highlight or note again, in another colour.\n3. Close the book and open it again.\n4. Highlights and notes (Windows: Ctrl+Shift+H), choose the first highlight.',
   'Both highlights show in their colours, with a line under them; the second covers the whole paragraph. They are still there after reopening. The list gives each colour, its words and note, in book order; choosing one goes there and says its colour and note.')
tc('NV-14', 'Navigation (Text mode)', BOTH, 'Text', 'High', True, 'A book with exercises (answer boxes, tick boxes, choices).',
   '1. Type an answer in a box, tick a tick box and pick a choice.\n2. Close the book and open it again.\n3. Windows: turn on screen reader mode; press E and Shift+E, and Enter on a box, a tick box and a choice.\n4. Read aloud a paragraph with a field in it.',
   'The screen reader says each field\'s name (its label or question) and kind. The answers are still there after reopening. In screen reader mode, E says each field and its answer, Enter opens a box to answer in, ticks a tick box and picks a choice, and the formatted view shows the same answers. Read aloud says the field and its answer. No buttons or hidden fields from the book show.')
tc('NV-13', 'Navigation (Text mode)', BOTH, 'Text', 'Medium', True, 'A book with two or more highlights.',
   '1. Windows: F8 and Shift+F8. Both: Where am I at a highlight.\n2. In Highlights and notes, change a colour or note, delete one, and show one colour only.\n3. Turn Show highlights off (Windows: View menu; Android: the switch on the Highlights screen), then on.\n4. Export, as a web page and as a text file, and open the file.',
   'F8 goes to each highlight in turn and reads it with its note. Where am I says the highlight here. Changes show at once in the text. Hidden highlights lose their colours but stay in the list. The exported file has a heading for each highlight, its words and its note.')

# Book sync, Text mode
tc('SY-01', 'Sync with screen reader (Text mode)', BOTH, 'Text', 'High', False, 'Screen reader running. A book open in Text mode.',
   '1. Play.\n2. Pause after a paragraph or two.\n3. Read on with your screen reader (NVDA: Down Arrow or say all; TalkBack: swipe right).',
   'The screen reader goes on from where the voice stopped.')
tc('SY-02', 'Sync with screen reader (Text mode)', BOTH, 'Text', 'High', False, 'NVDA: Settings, Browse mode, "Automatically set system focus to focusable elements" turned on.',
   '1. Move through the book with your screen reader.\n2. Press Play (Windows: Ctrl+Space).',
   'The voice starts at the paragraph where the screen reader was.')
tc('SY-03', 'Sync with screen reader (Text mode)', BOTH, 'Text', 'High', False, 'A book open.',
   '1. Read for a while with your screen reader alone.\n2. Close AbleRead completely.\n3. Open it and the same book again.',
   'The book opens at the paragraph you reached.')

# Screen reader mode, Windows
tc('SR-01', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', False, 'A book open. NVDA, JAWS or Narrator running.',
   '1. Press Ctrl+Shift+R.\n2. Read with Up and Down Arrow, then with say all.',
   'AbleRead says screen reader mode is on. The book is plain text that you read line by line, chapter after chapter, without pressing any buttons.')
tc('SR-02', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', False, 'Screen reader mode on, paused.',
   'Press H and Shift+H, then 1 to 6 (Shift for previous).',
   'Moves to the next or previous heading (or heading at that level) and says "Heading level n" and its text.')
tc('SR-03', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'Medium', False, 'Screen reader mode on, a book with links, tables and lists.',
   'Try P (page), K (link; Enter follows it), T (table; Enter opens it as a table, Escape closes it), L and I (list, list item), G, F, S (image, figure, separator), ] and [ (section), full stop and Shift+full stop (sentence), = (how far through).',
   'Each key moves to the next one of its kind and says what is there. Shift goes backwards. Tables open as a real table read cell by cell with the arrow keys.')
tc('SR-04', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'Medium', False, 'Screen reader mode on.',
   '1. Follow a link with K, then Enter.\n2. Press Backspace.\n3. Press Shift+Backspace.',
   'Backspace returns to the link; Shift+Backspace goes to its target again.')
tc('SR-05', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', True, 'Screen reader mode on, paused.',
   '1. Press H (or Shift+H) once or twice.\n2. Straight away, without any arrow key, press Ctrl+Space.',
   'The voice starts at the heading you moved to (in 0.12.1 it started at the old place until you pressed an arrow key).')
tc('SR-06', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', True, 'Screen reader mode on, reading aloud.',
   '1. While the voice reads, press H, then Shift+H.\n2. Pause (Ctrl+Space) and read the current line with your screen reader (NVDA: NVDA+Up Arrow).',
   'The voice jumps to each heading and reads on from there. After pausing, the screen reader is at the place the voice reached.')
tc('SR-07', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', True, 'Screen reader mode on, reading aloud, a book with a table of contents.',
   '1. While the voice reads, press Ctrl+Page Down, then Ctrl+Page Up.\n2. Without stopping, read the current line with your screen reader.\n3. Pause and read on with the screen reader.',
   'The voice moves to the next or previous section. The screen reader\'s cursor is at the same place straight away, without stopping and starting reading aloud.')
tc('SR-08', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', True, 'Screen reader mode on, paused, a book with page numbers.',
   '1. Press Alt+Page Down a few times, then Alt+Page Up.\n2. After each, read the current line, then press Down Arrow.',
   'AbleRead says "Page n" and the text from where the page starts. Reading the current line gives that same text; it isn\'t two or three lines further on (as it was in 0.12.1).')
tc('SR-09', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', True, 'Screen reader mode on, reading aloud, a book with page numbers.',
   '1. While the voice reads, press Alt+Page Down.\n2. Pause and read the current line.',
   'AbleRead says the page number; the voice goes on from the new page. After pausing, the screen reader is where the voice stopped.')
tc('SR-10', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', True, 'Screen reader mode on, reading aloud.',
   '1. Press Ctrl+T.\n2. Choose another chapter with the arrow keys and press Enter.\n3. Read the current line with your screen reader.',
   'The voice moves to that chapter. Focus returns to the book text, and the screen reader is at the chapter the voice is reading.')
tc('SR-11', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', True, 'Screen reader mode on, reading aloud.',
   '1. Press Ctrl+T.\n2. Press Escape without choosing an entry.\n3. Read the current line.',
   'Focus returns to the book text, at the place the voice is reading (not an earlier place).')
tc('SR-12', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', True, 'Screen reader mode on, a bookmark saved elsewhere in the book, reading aloud.',
   '1. While the voice reads, open Bookmarks (Ctrl+Shift+B) and choose the bookmark.',
   'AbleRead says the bookmark. The voice moves to the bookmark and reads from there. The screen reader is at the bookmark too.')
tc('SR-13', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', False, 'Screen reader mode on, reading aloud, a book with page numbers.',
   '1. While the voice reads, press Ctrl+G, type a page number, Enter.\n2. Pause and read the current line.',
   'The voice and the screen reader both move to that page (this worked in 0.12.1; check it still does).')
tc('SR-14', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', False, 'Screen reader mode on, reading aloud.',
   '1. Press Alt+Right and Alt+Left a few times.\n2. Pause and read on with the screen reader.',
   'The voice moves phrase by phrase. After pausing, the screen reader goes on from where the voice stopped (this worked in 0.12.1; check it still does).')
tc('SR-15', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', True, 'Screen reader mode on.',
   '1. Press Ctrl+Space and listen for a minute without touching the keyboard.\n2. In "What happened", write which one you hear.',
   'Only the voice reads the book. The screen reader stays quiet, apart from short messages such as a heading\'s name. Please write either "screen reader reads over the voice" or "only the voice is heard".')
tc('SR-16', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', False, 'Screen reader mode on.',
   'For about 20 minutes, mix reading aloud with reading by screen reader the way you really read: pause, read on, jump by heading and page, play again.',
   'Every command keeps working, every time. If one stops, write the time.')
tc('SR-17', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'Medium', True, 'Screen reader mode on.',
   '1. Settings (Ctrl+Comma), turn off "Use the Windows text box", close Settings.\n2. Repeat SR-05 and SR-06.\n3. Turn the setting back on.',
   'Both work the same with the setting off as with it on.')
tc('SR-18', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'Medium', False, 'Narrator running (Windows+Ctrl+Enter), screen reader mode on.',
   'Read with the arrow keys, H and Shift+H, and the full stop key.',
   'Narrator reads each line and heading. Known limit: Narrator doesn\'t hear AbleRead\'s other messages in the book text.')
tc('SR-19', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'Medium', False, 'Screen reader mode on, part way through a book.',
   'Press Ctrl+Shift+R to turn screen reader mode off, then on again.',
   'Off: the book is shown formatted, at the same place. On: the cursor returns to the same place.')

# Android, TalkBack
tc('TB-01', 'TalkBack (Android)', A, 'Screen reader', 'High', False, 'TalkBack on. A book open.',
   '1. Choose Screen reader at the top of the reader.\n2. Read straight through with swipes or "Read from next item".',
   'The whole book reads as one page, from chapter to chapter, without pressing buttons.')
tc('TB-02', 'TalkBack (Android)', A, 'Screen reader', 'Medium', False, 'TB-01 done.',
   'Use TalkBack reading controls: Headings, Links, Lines, Paragraphs.',
   'Each control moves through the book as on a web page. Links take you to their target.')
tc('TB-03', 'TalkBack (Android)', A, 'Any', 'High', False, 'TalkBack on. A book open.',
   '1. Read some way with TalkBack.\n2. Close the book and open it again.\n3. Press Play.',
   'TalkBack starts at the paragraph you reached. Play reads aloud from there.')
tc('TB-04', 'TalkBack (Android)', A, 'Text', 'High', False, 'TalkBack on. A book open in Text mode.',
   '1. Play.\n2. Pause.\n3. Swipe right to read on with TalkBack.',
   'TalkBack goes on from where the voice stopped.')
tc('TB-05', 'TalkBack (Android)', A, 'Text', 'Medium', False, 'TalkBack on.',
   'Press Next phrase and Next heading several times.',
   'TalkBack stays on the button and reads the new text, so you can press it again.')
tc('TB-06', 'TalkBack (Android)', A, 'Any', 'Medium', False, 'TalkBack on.',
   'Move through every screen: My books, the reader, Contents, More reading options, Settings, Online libraries, Help.',
   'Every button and control has a clear name. Nothing is unlabelled.')

# Settings and display
tc('DS-01', 'Settings and display', BOTH, 'Text', 'Medium', False, 'A text book open.',
   '1. Settings, Display, Highlight while reading aloud: try by phrase, by sentence, by word, off.\n2. Play each time.',
   'The highlight follows the voice by the unit chosen (word and sentence on Android need Android 8 or later).')
tc('DS-02', 'Settings and display', BOTH, 'Text', 'Low', False, 'A sighted helper, if available.',
   'Settings, Display, Highlight colour: try each colour.',
   'The highlight shows in the chosen colour, or underlined only.')
tc('DS-03', 'Settings and display', BOTH, 'Text', 'Medium', False, 'More than one voice installed.',
   'Settings, Voice for reading aloud: choose another voice, then Automatic.',
   'Reading aloud uses the voice chosen; Automatic matches the book\'s language.')
tc('DS-04', 'Settings and display', W, 'Text', 'Low', False, 'A book open.',
   'Ctrl+Plus, Ctrl+Minus, Ctrl+0.',
   'The text grows, shrinks and returns to normal size.')
tc('DS-05', 'Settings and display', BOTH, 'Any', 'Medium', False, 'Some settings changed.',
   'Close AbleRead completely and open it again.',
   'Your settings are remembered.')

# eBraille and maths
tc('EB-01', 'eBraille and maths', BOTH, 'Text', 'Medium', False, 'An eBraille book.',
   '1. Open it.\n2. Windows: Ctrl+Shift+T to switch between print text and braille.',
   'It opens as print text, translated from braille. The switch shows the braille cells, and switches back.')
tc('EB-02', 'eBraille and maths', W, 'Any', 'Low', False, 'An EPUB (not eBraille) open.',
   'Press Ctrl+Shift+T.',
   'AbleRead says this works only in eBraille books, and nothing changes.')
tc('EB-03', 'eBraille and maths', W, 'Screen reader mode', 'Low', False, 'A book with maths (equations), screen reader mode on.',
   'Press M to move to an equation, then Enter. Escape closes it.',
   'The equation opens on its own, with its words first, then the equation as drawn.')

# Keyboard, help and logs
# New in 0.14.0: right-to-left languages, reading aloud, a voice for each language, the screen off
tc('RL-01', 'Right-to-left languages', BOTH, 'Text', 'High', True, 'An Urdu, Arabic or Persian book (for example from Sugamya Pustakalaya).',
   '1. Open the book.\n2. Look at, or read with your screen reader, a few paragraphs and the contents.\n3. Turn on screen reader mode (Windows: Ctrl+Shift+R; Android: Screen reader) and read a few lines.',
   'Lines start on the right and read from right to left, with punctuation and numbers in the right places, in every mode. The screen reader reads the text in its language (Urdu, not English). Titles and contents entries line up on the right.')
tc('RL-02', 'Right-to-left languages', BOTH, 'Text', 'Medium', True, 'An English book with an Urdu or Arabic passage, or an Urdu book with English passages.',
   '1. Find a paragraph in the other language.\n2. Read it, and read it aloud with Play.',
   'Each paragraph lines up by its own language: English on the left, Urdu on the right. Read aloud uses a voice for each.')
tc('RA-01', 'Reading aloud', BOTH, 'Text', 'High', True, 'A book open.',
   '1. Set a sleep timer of 5 minutes (Windows: Playback, Sleep timer or Ctrl+Shift+S; Android: More reading options, Sleep timer).\n2. Press Play.\n3. Ask Where am I? after a minute.\n4. Wait for the timer to end.',
   'Where am I? says how long is left. Reading stops after 5 minutes.')
tc('RA-02', 'Reading aloud', BOTH, 'Audio', 'High', True, 'A book with recorded narration (Sugamya DAISY audio book).',
   '1. Play.\n2. Skip forward and Skip back (Windows: Alt+Shift+Right and Alt+Shift+Left; Android: More reading options, and the lock screen or headphone buttons).\n3. In Settings, change how far Skip moves, and skip again.',
   'Each skip moves the narration by the seconds chosen (10 to start with), forward or back.')
tc('RA-03', 'Reading aloud', BOTH, 'Any', 'Medium', True, 'A book open.',
   '1. Go to time or percentage (Windows: Ctrl+Shift+G; Android: More reading options).\n2. Type 50 and go.\n3. In a book with recorded narration, type a time such as 1:30 and go.',
   '50 goes halfway through the book. The time goes to that point in the narration.')
tc('RA-04', 'Reading aloud', BOTH, 'Text', 'Medium', True, 'A book with page numbers, notes or pictures (Structures sample).',
   '1. In Settings, turn off reading page numbers, notes, sidebars and picture descriptions.\n2. Play through the parts that have them.\n3. Turn them back on and play again.',
   'With the settings off, those parts are left out of reading aloud and Next and Previous phrase step over them. With them on, they are read ("Picture: ...").')
tc('RA-05', 'Reading aloud', BOTH, 'Text', 'Medium', True, 'A book with a table or list (Structures sample).',
   '1. Go into the table or list.\n2. Step out of it (Windows: Ctrl+Shift+E; Android: More reading options).\n3. Select a few words and choose Read selected text (Windows: Ctrl+Shift+Space; Android: More reading options).',
   'Step out goes to what follows the table or list. Read selected text reads only the words selected, then stops.')
tc('RA-06', 'Reading aloud', BOTH, 'Text', 'High', True, 'Voice set to Automatic in Settings. The Languages sample, or a Hindi book with English in it. Windows: a Hindi voice added (Windows Settings, Time and language, Speech).',
   '1. Play through paragraphs in different languages.\n2. On Windows, remove or don\'t add the Hindi voice and play a Hindi passage.',
   'Each passage is read by a voice for its language: Hindi by a Hindi voice, English by an English one. With no Hindi voice, AbleRead says how to add one.')
tc('RA-07', 'Reading aloud', A, 'Any', 'High', True, 'A book open.',
   '1. Press Play.\n2. Lock the phone, then unlock it. Switch to another app and back.\n3. On the lock screen and in the notification, use Pause, Play, and Skip back and forward.\n4. With headphones, press their play button. Unplug them while reading.',
   'Reading goes on with the screen locked and in another app. The lock-screen, notification and headphone buttons work. Reading pauses when the headphones are unplugged and for a phone call.')

# Fixes for testers' reports in 0.14.0
tc('FX-01', 'Fixes for your reports', A, 'Screen reader', 'High', True, 'TalkBack on. A book open, in Text or Text and audio mode.',
   '1. Add a bookmark (More reading options, Add bookmark), and choose Add.\n2. Go to another part of the book, then open Bookmarks and choose the bookmark.',
   'After adding the bookmark, and after choosing it, TalkBack goes to the bookmarked text, not to the buttons at the top.')
tc('FX-02', 'Fixes for your reports', A, 'Any', 'High', True, 'TalkBack on.',
   '1. Online libraries, Sugamya Pustakalaya, Sign in.\n2. Swipe through the fields and buttons.\n3. Do the same in Settings, Settings Display, and Help.',
   'Each field and button is read with its name only: no "in list" and no number after it.')
tc('FX-03', 'Fixes for your reports', W, 'Any', 'High', True, 'AbleRead open with a book.',
   '1. Open My books, Online libraries, Settings and Help in turn, and close each.\n2. On each, read the window title (NVDA: Insert+T; JAWS: Insert+T; Narrator: Narrator+T).',
   'The title names the screen shown: "My books - AbleRead", "Settings - AbleRead" and so on, and the book\'s title again when you are back in the book.')
tc('FX-04', 'Fixes for your reports', W, 'Text', 'High', True, 'Two or more books in My books.',
   '1. Open a book.\n2. Open My books (Ctrl+B) and open another book.\n3. Do it again, back to the first book.',
   'Each time, the screen reader starts in the book text at the place you left it, not at the end of the window.')

# Fixes in 0.15.1 for your 0.15.0 reports: please retest these first
tc('RT-01', 'Fixes in 0.15.1 (retest)', BOTH, 'Audio', 'High', True, 'An audio-only DAISY book with long recordings (for example Turning Point).',
   '1. Play for at least 20 seconds into a recording.\n2. Pause, wait, then Play.\n3. Do it a few times, with Ctrl+Space on Windows.',
   'Play carries on from where you paused, not from the start of the recording. Each key press pauses or plays once. (Issue 43)')
tc('RT-02', 'Fixes in 0.15.1 (retest)', W, 'Screen reader', 'High', True, 'Screen reader mode on. NVDA or JAWS. A book with a contents list.',
   '1. Press Play and let it read for a while.\n2. Press Ctrl+T, then Escape.\n3. Read the current line (NVDA: Insert+Up Arrow).',
   'The cursor is on the phrase being read, not where reading started, and reading goes on. (Issue 44, SR-11)')
tc('RT-03', 'Fixes in 0.15.1 (retest)', W, 'Screen reader', 'High', True, 'Screen reader mode on. The Arabic sample books (The Fruit of Conflict, Sanaa in Space).',
   '1. Move through the headings and picture descriptions.\n2. Look at which side they are on, or check with the screen reader\'s alignment.',
   'Every Arabic heading and picture description is on the right, like the rest of the text. (Issues 36 and 42)')
tc('RT-04', 'Fixes in 0.15.1 (retest)', W, 'Screen reader', 'High', True, 'Screen reader mode on. A precision touchpad.',
   '1. In the book text, swipe sideways with two fingers.',
   'Each swipe moves one step, as with screen reader mode off. (Issue 38)')
tc('RT-05', 'Fixes in 0.15.1 (retest)', W, 'Any', 'High', True, 'A book open. NVDA.',
   '1. Open Settings and move to a check box.\n2. Press Ctrl+Space.\n3. Close Settings, and press Play in screen reader mode.',
   'Ctrl+Space plays or pauses without ticking the check box. When Play starts, NVDA does not read the phrase over the voice. (Issues 39 and 40)')
tc('RT-06', 'Fixes in 0.15.1 (retest)', W, 'Text', 'High', True, 'A book open part way through a chapter.',
   '1. Switch the reading mode (Text only, Text and audio), and screen reader mode on and off.\n2. Press Play.',
   'The place stays where it was each time; Play starts there, not at the start of the chapter. (Issue 41)')
tc('RT-07', 'Fixes in 0.15.1 (retest)', W, 'Text', 'Medium', True, 'Settings, Display: Highlight while reading aloud, By word.',
   '1. Play a book with the device voice.\n2. Change a display setting (text size), and Play again.\n3. Close and reopen the book, and Play again.',
   'The word being read is highlighted every time.')
tc('RT-08', 'Fixes in 0.15.1 (retest)', BOTH, 'Any', 'Medium', True, 'A book without page numbers (for example A Python Data Analyst\'s Toolkit). Windows: toolbar with icons only (Settings).',
   '1. Windows: press Ctrl+Page Down, then Tab through the toolbar buttons with NVDA.\n2. Android: in More reading options, choose Next page; or set swipes to move by page and swipe.',
   'It says "This book has no page numbers." On Windows, each toolbar button is read once, not twice.')
tc('RT-09', 'Fixes in 0.15.1 (retest)', BOTH, 'Any', 'High', True, 'Signed in or not. Sugamya Pustakalaya open.',
   '1. Choose Books by language, then Hindi.\n2. Open Filters (Android: the Filters button at the top; Windows: below the list), tick one format, for example DAISY audio, and choose Show books.\n3. Open Popular books, open Filters, and tick a language.',
   'Each list shows only books in the ticked languages and formats, and says how many were found. The Filters lists say how many books of each language or format are in the list.')
tc('RT-10', 'Fixes in 0.15.1 (retest)', W, 'Text', 'Medium', True, 'The Windows voice you usually use for English.',
   '1. Open an English book and press Play.\n2. If AbleRead says there is no Windows voice for English, open Help, Open log folder, and find the line that starts with "Voices:".',
   'English is read aloud. If not, the message says AbleRead uses the voices in Windows Settings, Time and language, Speech. Please send the "Voices:" line from the log, and the names of the English voices you have installed.')

# New in 0.14.1: Start reading, online libraries, Settings tabs, Android menus
tc('ST-01', 'Start reading (0.14.1)', W, 'Any', 'High', True, 'AbleRead open.',
   '1. Close the book (Ctrl+W).\n2. Tab to each of the four buttons: Open a book on this computer, Find a book in an online library, My books, Try a sample book.\n3. Choose Try a sample book, and play it.\n4. Close it, and try each of the other buttons.',
   'The four buttons are read with their names. The sample book opens, with text and recorded audio. Each button does what it says.')
tc('ST-02', 'Start reading (0.14.1)', A, 'Any', 'High', True, 'AbleRead installed fresh, or all books removed from My books.',
   '1. Open My books.\n2. Swipe through: Add a book from this phone, Find a book in an online library, Try a sample book.\n3. Choose Try a sample book and play it.',
   'The three choices are read with their names and work. The sample book opens and plays.')
tc('ST-03', 'Start reading (0.14.1)', W, 'Any', 'Low', True, 'A book open.',
   '1. Look at the toolbar: each button shows its name next to its icon.\n2. Settings, General: turn off the toolbar labels, then on.',
   'Labels show by default and can be hidden. The screen reader reads each button\'s name either way.')
tc('OL-01', 'Online libraries (0.14.1)', W, 'Any', 'High', True, 'Signed in to Sugamya Pustakalaya.',
   '1. Online libraries (Ctrl+L), Sugamya Pustakalaya.\n2. Type a word in the search box and press Enter.\n3. Press Tab through the window and count the stops.\n4. In the list of results, use Up and Down Arrow, Page Up and Page Down, Home and End, then Enter on a book.\n5. Use More results.',
   'Enter in the search box searches. The results list is one Tab stop (about 7 stops in all, not 28). The arrow keys move through the books, Page Up and Page Down by 10, and Enter opens the book. More results adds the next page.')
tc('OL-02', 'Online libraries (0.14.1)', W, 'Any', 'Medium', True, 'AbleRead open.',
   '1. Online libraries, Project Gutenberg.\n2. Search, and browse a category or grade list with the arrow keys.\n3. In Sugamya Pustakalaya, browse categories and Popular books the same way.',
   'Each list is one Tab stop and works with the arrow keys and Enter, in both libraries.')
tc('SE-01', 'Settings tabs (0.14.1)', W, 'Any', 'High', True, 'AbleRead open.',
   '1. Open Settings.\n2. On the tabs, use Left and Right Arrow.\n3. Tab into a tab\'s settings, then press Ctrl+Tab and Ctrl+Shift+Tab.\n4. Change a setting on each of the five tabs, close Settings and open it again.',
   'The screen reader says each tab and its number (for example "Display, tab, 2 of 5"). Ctrl+Tab and Ctrl+Shift+Tab move to the next and previous tab from anywhere. Every setting is on a tab, and changes are kept.')
tc('AM-01', 'Android menus (0.14.1)', A, 'Any', 'High', True, 'A book open. TalkBack on.',
   '1. Find the Add bookmark button at the top of the reader and use it.\n2. Open More reading options.\n3. Swipe by heading: Bookmarks and notes, Go to, Reading aloud, This book, App.\n4. Try each command you used before.',
   'Add bookmark has its own button. More reading options has the five groups with headings, and every command is still there and works.')
tc('AM-02', 'Android menus (0.14.1)', A, 'Any', 'Medium', True, 'TalkBack on.',
   '1. Open Settings.\n2. Swipe through: Text size and colours first, then More display options.\n3. Open More display options: Text, Colours, Spacing and layout, While reading aloud, Page numbers.',
   'Each group has a heading and a line saying what it holds. Every display setting from before is still there.')
tc('AM-03', 'Android menus (0.14.1)', A, 'Any', 'High', True, 'A book open. TalkBack on.',
   '1. Swipe to the mode buttons (Text only, Text and audio, and so on) and choose each.\n2. Swipe past the mode buttons.',
   'A line under the buttons says what the chosen mode does. TalkBack never stops on an empty item that reads nothing (Prince\'s silent button).')

# New in 0.15.0: swipe gestures
tc('GS-01', 'Swipe gestures (0.15.0)', A, 'Text', 'High', True, 'TalkBack off. A book open in Text or Text and audio mode.',
   '1. Swipe left on the book text with one finger.\n2. Swipe right.\n3. Swipe left several times quickly.',
   'Swipe left moves to the next phrase, swipe right back one. The screen does not scroll sideways, and nothing else happens.')
tc('GS-02', 'Swipe gestures (0.15.0)', BOTH, 'Text', 'High', True, 'Touch screen (or touchpad on Windows). A book with headings and page numbers.',
   '1. Settings (Windows: Navigation tab; Android: Touch gestures): set "Swipe ... moves by" to Page, then swipe.\n2. Set it to Heading, then swipe.\n3. Set it back to Phrase.',
   'Each swipe moves one page, then one heading, as chosen. The setting is kept after closing the app.')
tc('GS-03', 'Swipe gestures (0.15.0)', A, 'Any', 'High', True, 'TalkBack off. A book open.',
   '1. Swipe left and right with two fingers.\n2. Tap once with two fingers.\n3. Tap with two fingers again.',
   'Two-finger swipes move to the next and previous heading. A two-finger tap starts reading aloud; the next one pauses it.')
tc('GS-04', 'Swipe gestures (0.15.0)', A, 'Screen reader', 'High', True, 'TalkBack on. A book open.',
   '1. Swipe on the book text: TalkBack moves as usual (AbleRead\'s swipes are off while TalkBack runs).\n2. Move to the Play button and open its actions (swipe up then right, or the TalkBack menu, Actions).\n3. Try each action: Next and Previous phrase, Next and Previous heading, Next and Previous page, Skip forward and back, Where am I.',
   'TalkBack\'s own swipes are not affected. The Play button lists the actions, and each one does what it says and is announced.')
tc('GS-05', 'Swipe gestures (0.15.0)', BOTH, 'Text', 'Medium', True, 'An Urdu or Arabic book (right to left). Gestures on.',
   'Swipe right, then left.',
   'In a right-to-left book the directions are reversed: swipe right moves on, swipe left goes back.')
tc('GS-06', 'Swipe gestures (0.15.0)', W, 'Text', 'High', True, 'A Windows PC with a touch screen. Narrator off. A book open.',
   '1. Swipe left and right on the book text with one finger.\n2. Swipe with two fingers.\n3. Tap with two fingers, twice.\n4. With NVDA or JAWS running, try again and note what happens.',
   'As on Android: one finger moves by phrase (or the chosen unit), two fingers by heading, two-finger tap plays and pauses. Write down what happens with NVDA or JAWS running, as their touch modes may take over the gestures.')
tc('GS-07', 'Swipe gestures (0.15.0)', W, 'Text', 'High', True, 'A laptop with a precision touchpad. Narrator off. A book open.',
   '1. With two fingers on the touchpad, swipe left, then right, as if scrolling sideways.\n2. Make one long sideways swipe.',
   'Each swipe moves one step (next or previous phrase, or the chosen unit). A long swipe still moves only one step, not several.')
tc('GS-08', 'Swipe gestures (0.15.0)', BOTH, 'Text', 'Medium', True, 'Gestures on.',
   '1. Settings: turn off swipe gestures (Windows: Navigation, Touch gestures; Android: Touch gestures).\n2. Swipe on the book text.\n3. Turn them back on.',
   'With gestures off, swiping does nothing in AbleRead (the page may scroll normally). With them on, swipes work again.')
tc('GS-09', 'Swipe gestures (0.15.0)', W, 'Screen reader', 'Medium', True, 'Touch screen or touchpad. A book open.',
   '1. Start Narrator (Ctrl+Windows+Enter).\n2. Swipe on the book text.\n3. Stop Narrator and swipe again.',
   'While Narrator runs, its own gestures work and AbleRead\'s swipes are off. Once Narrator stops, AbleRead\'s swipes work again.')
tc('GS-10', 'Swipe gestures (0.15.0)', BOTH, 'Text', 'Medium', True, 'A book with a wide table (Structures sample). Gestures on.',
   '1. Swipe sideways inside the wide table.\n2. Select some text (long press on Android), and drag the selection handles sideways.',
   'Inside the table, swiping scrolls the table instead of moving in the book. Selecting text works normally and doesn\'t move the reading place.')

# New in 0.15.0: App language and the text of every screen
tc('TX-01', 'App language and text (0.15.0)', BOTH, 'Any', 'High', True, 'AbleRead open.',
   '1. Settings (Windows: General tab; Android: Language): find App language.\n2. Open the list.\n3. Choose English, close the app and open it again.\n4. Set it back to "Same as Windows" (Android: "Same as the phone").',
   'App language lists "Same as Windows" (or "Same as the phone") and English. Choosing either keeps everything in English, and the choice is kept. (Other languages appear once they are translated.)')
tc('TX-02', 'App language and text (0.15.0)', W, 'Any', 'High', True, 'AbleRead open. A screen reader on.',
   '1. Go through every menu (Alt), every Settings tab, My books, Online libraries, Help and the Start reading screen.\n2. Listen to every name, button, field and message.',
   'Everything reads as before, in plain English: no empty buttons, no missing labels, no words in braces such as {title} or {count}, and no strange symbols. Menu access keys (the underlined letters) still work. Write down anything odd with where you found it.')
tc('TX-03', 'App language and text (0.15.0)', A, 'Any', 'High', True, 'TalkBack on.',
   '1. Swipe through every screen: My books, the reader and its buttons, More reading options, Online libraries, Settings, Help, Highlights and notes, Bookmarks.\n2. Listen to every name, button and message.',
   'Everything reads as before: no empty items, no missing labels, no words in braces such as {name}, and no strange symbols. Write down anything odd with where you found it.')
tc('TX-04', 'App language and text (0.15.0)', BOTH, 'Any', 'High', True, 'A book open.',
   '1. Add three bookmarks, then delete one.\n2. Add two highlights, then delete one.\n3. Ask Where am I? (Windows: Ctrl+I) in different places.\n4. Search an online library and listen to how many books were found.',
   'Messages with numbers and names read correctly, for example "Deleted (the bookmark\'s name). 2 left." and "1 book" or "3 books" (not "1 books"). The book title, page or name is filled in, never shown as {name} or {count}.')
tc('TX-05', 'App language and text (0.15.0)', W, 'Any', 'Medium', True, 'AbleRead open.',
   '1. Try to open a file that is not a book (for example a .txt renamed to .epub).\n2. Search Sugamya with the internet off.\n3. Sign in to Sugamya with a wrong password.',
   'Each error message is a full, clear sentence in English, with no braces or code words.')

tc('KB-01', 'Keyboard, help and log', W, 'Any', 'Medium', False, 'AbleRead open.',
   'Press Tab and Shift+Tab repeatedly, all the way round the window.',
   'Focus goes round the window\'s controls; it never lands in the app\'s menu by itself.')
tc('KB-02', 'Keyboard, help and log', W, 'Any', 'Medium', False, 'AbleRead open.',
   'Press Alt and explore every menu: File, Reading, Playback, Navigate, View, Help.',
   'Each command is listed with its shortcut key, and works from the menu.')
tc('KB-03', 'Keyboard, help and log', W, 'Any', 'Medium', False, 'AbleRead open.',
   'Press F1.',
   'The list of reading commands opens and is easy to read with the screen reader.')
tc('KB-04', 'Keyboard, help and log', BOTH, 'Any', 'High', False, 'AbleRead open.',
   'Windows: Help, Open log folder. Android: Help, Copy the app log, then paste it into a mail.',
   'The log folder opens with reader.log (Windows), or the log is copied (Android). Attach or paste it into your reply.')
tc('KB-05', 'Keyboard, help and log', BOTH, 'Any', 'Low', False, 'A GitHub account (optional).',
   'Help, Report a problem.',
   'The tester feedback form opens in your browser.')
tc('KB-06', 'Keyboard, help and log', BOTH, 'Any', 'Medium', False, 'AbleRead open for a while.',
   'Use AbleRead for about 30 minutes, switching to other apps and back now and then.',
   'Nothing becomes slow or stops working. If it does, write the time.')

tw = wb.create_sheet('Test cases')
headers = ['ID', 'Area', 'Platform', 'Mode', 'Priority', 'New since 0.12.1', 'Preconditions', 'Steps', 'Expected result',
           'Result', 'What happened', 'Time (for the log)', 'Notes']
widths = [9, 22, 14, 16, 9, 10, 30, 50, 50, 15, 45, 12, 30]
for c, (h, wdt) in enumerate(zip(headers, widths), 1):
    x = tw.cell(1, c, h); x.font = HEAD; x.fill = NAVY; x.alignment = Alignment(wrap_text=True, vertical='center')
    tw.column_dimensions[x.column_letter].width = wdt
for i, row in enumerate(cases, 2):
    for c, v in enumerate(row, 1):
        x = tw.cell(i, c, v); x.font = N; x.alignment = WRAP; x.border = BOX
        if row[5] == 'Yes' and c <= 9:
            x.fill = NEW
    for c in range(10, 14):
        x = tw.cell(i, c, None); x.font = N; x.alignment = WRAP; x.fill = FILL; x.border = BOX
last = len(cases) + 1
tab = Table(displayName='TestCases', ref=f'A1:M{last}')
tab.tableStyleInfo = TableStyleInfo(name='TableStyleLight1', showRowStripes=False)
tw.add_table(tab)
dv = DataValidation(type='list', formula1='"' + ','.join(RESULTS) + '"', allow_blank=True,
                    promptTitle='Result', prompt='Choose Pass, Fail, Partly works, Blocked, Not tested or Not applicable. Alt+Down Arrow opens the list.',
                    errorTitle='Result', error='Please choose one of the results in the list.')
dv.showInputMessage = True
dv.showErrorMessage = True
tw.add_data_validation(dv)
dv.add(f'J2:J{last}')
for val, color in [('Pass', 'C6EFCE'), ('Fail', 'FFC7CE'), ('Partly works', 'FFEB9C'), ('Blocked', 'D9D9D9')]:
    tw.conditional_formatting.add(f'J2:J{last}', FormulaRule(formula=[f'$J2="{val}"'], fill=PatternFill('solid', fgColor=color)))
tw.freeze_panes = 'C2'
tw.print_title_rows = '1:1'
tw.page_setup.orientation = 'landscape'
tw.page_setup.fitToWidth = 1
tw.page_setup.fitToHeight = 0
tw.sheet_properties.pageSetUpPr.fitToPage = True

# ---------------------------------------------------------------- Summary
sm = wb.create_sheet('Summary')
areas = []
for row in cases:
    if row[1] not in areas:
        areas.append(row[1])
cols = ['Area', 'Test cases'] + RESULTS + ['Not filled in', 'Done']
for c, h in enumerate(cols, 1):
    x = sm.cell(1, c, h); x.font = HEAD; x.fill = NAVY; x.alignment = Alignment(wrap_text=True, vertical='center')
sm.column_dimensions['A'].width = 36
for c in range(2, len(cols) + 1):
    sm.column_dimensions[sm.cell(1, c).column_letter].width = 13
area_rng = f"'Test cases'!$B$2:$B${last}"
res_rng = f"'Test cases'!$J$2:$J${last}"
for i, area in enumerate(areas + ['All areas'], 2):
    sm.cell(i, 1, area).font = B if area == 'All areas' else N
    crit = '"*"' if area == 'All areas' else f'$A{i}'
    sm.cell(i, 2, f'=COUNTIFS({area_rng},{crit})')
    for j, res in enumerate(RESULTS):
        col = sm.cell(1, 3 + j).column_letter
        sm.cell(i, 3 + j, f'=COUNTIFS({area_rng},{crit},{res_rng},{col}$1)')
    nf = 3 + len(RESULTS)
    first_res = sm.cell(i, 3).column_letter
    last_res = sm.cell(i, 2 + len(RESULTS)).column_letter
    sm.cell(i, nf, f'=B{i}-SUM({first_res}{i}:{last_res}{i})')
    d = sm.cell(i, nf + 1, f'=IF(B{i}=0,0,(B{i}-{sm.cell(i, nf).column_letter}{i})/B{i})')
    d.number_format = '0%'
    for c in range(1, len(cols) + 1):
        sm.cell(i, c).border = BOX
        if c > 1:
            sm.cell(i, c).font = B if area == 'All areas' else N
r = len(areas) + 4
sm.cell(r, 1, 'High priority tests not filled in').font = B
sm.cell(r, 2, f"=COUNTIFS('Test cases'!$E$2:$E${last},\"High\",{res_rng},\"\")").font = B
sm.cell(r + 1, 1, 'New since 0.12.1, Fail or Partly works').font = B
sm.cell(r + 1, 2, f"=COUNTIFS('Test cases'!$F$2:$F${last},\"Yes\",{res_rng},\"Fail\")+COUNTIFS('Test cases'!$F$2:$F${last},\"Yes\",{res_rng},\"Partly works\")").font = B
sm.cell(r + 3, 1, 'This sheet counts the results you choose on the "Test cases" sheet. Nothing to fill in here.').font = Font(name=F, size=11, italic=True)
sm.freeze_panes = 'B2'

# ---------------------------------------------------------------- New bugs
# Problems no test case covers, or extra ones found while doing a test.
nb = wb.create_sheet('New bugs')
nb_headers = ['Bug ID', 'Date and time', 'Platform', 'Mode', 'Area', 'Found during test', 'Book', 'Steps to make it happen',
              'What happened', 'What you expected', 'How bad', 'How often', 'Notes']
nb_widths = [9, 16, 16, 18, 24, 12, 24, 45, 45, 40, 16, 13, 30]
for c, (h, wdt) in enumerate(zip(nb_headers, nb_widths), 1):
    x = nb.cell(1, c, h); x.font = HEAD; x.fill = NAVY; x.alignment = Alignment(wrap_text=True, vertical='center')
    nb.column_dimensions[x.column_letter].width = wdt
NB_ROWS = 40
for i in range(2, NB_ROWS + 2):
    x = nb.cell(i, 1, f'NB-{i - 1:02d}'); x.font = N; x.border = BOX; x.alignment = WRAP
    for c in range(2, len(nb_headers) + 1):
        y = nb.cell(i, c, None); y.font = N; y.fill = FILL; y.border = BOX; y.alignment = WRAP
nb_last = NB_ROWS + 1
nbt = Table(displayName='NewBugs', ref=f'A1:M{nb_last}')
nbt.tableStyleInfo = TableStyleInfo(name='TableStyleLight1', showRowStripes=False)
nb.add_table(nbt)


def listval(sheet, values, rng, title, prompt):
    v = DataValidation(type='list', formula1='"' + ','.join(values) + '"', allow_blank=True, promptTitle=title, prompt=prompt,
                       errorTitle=title, error='Please choose one of the values in the list (Alt+Down Arrow opens it).')
    v.showInputMessage = True
    v.showErrorMessage = True
    sheet.add_data_validation(v)
    v.add(rng)


listval(nb, ['Windows', 'Windows on ARM', 'Android'], f'C2:C{nb_last}', 'Platform', 'Windows, Windows on ARM or Android. Alt+Down Arrow opens the list.')
listval(nb, ['Text', 'Audio', 'Text and audio', 'Screen reader mode', 'Any'], f'D2:D{nb_last}', 'Mode', 'The reading mode. Alt+Down Arrow opens the list.')
listval(nb, areas + ['Other'], f'E2:E{nb_last}', 'Area', 'The part of the app. Alt+Down Arrow opens the list.')
SEVERITY = ['Blocks reading', 'Serious', 'Minor', 'Suggestion']
listval(nb, SEVERITY, f'K2:K{nb_last}', 'How bad', "Blocks reading: you can't go on. Serious: hard to work around. Minor: small. Suggestion: an idea. Alt+Down Arrow opens the list.")
listval(nb, ['Every time', 'Sometimes', 'Once'], f'L2:L{nb_last}', 'How often', 'Every time, Sometimes or Once. Alt+Down Arrow opens the list.')
for val, color in [('Blocks reading', 'FFC7CE'), ('Serious', 'FFEB9C')]:
    nb.conditional_formatting.add(f'K2:K{nb_last}', FormulaRule(formula=[f'$K2="{val}"'], fill=PatternFill('solid', fgColor=color)))
nb.freeze_panes = 'B2'
nb.print_title_rows = '1:1'
nb.page_setup.orientation = 'landscape'

# New bugs in the summary
r0 = sm.max_row + 2
sm.cell(r0, 1, 'New bugs reported').font = B
sm.cell(r0, 2, f"=COUNTA('New bugs'!$I$2:$I${nb_last})").font = B
for k, sev in enumerate(SEVERITY, 1):
    sm.cell(r0 + k, 1, f'New bugs: {sev}').font = N
    sm.cell(r0 + k, 2, f"=COUNTIFS('New bugs'!$K$2:$K${nb_last},\"{sev}\")").font = N

# ---------------------------------------------------------------- protection
# Every cell is locked except the yellow ones, so the test text can't be changed by mistake.
# Locked cells can still be selected, so screen readers move through and read everything.
for sheet in (ws, td, tw, nb, sm):
    for row in sheet.iter_rows():
        for cell in row:
            yellow = cell.fill is not None and cell.fill.fill_type == 'solid' and str(cell.fill.fgColor.rgb).endswith('FFF2CC')
            # The plan's own yellow sample is only an explanation: locked like the rest of it.
            cell.protection = Protection(locked=sheet is ws or not yellow)
    sheet.protection.sheet = True
    sheet.protection.password = PROTECT_PASSWORD
    sheet.protection.selectLockedCells = False    # False = allowed
    sheet.protection.selectUnlockedCells = False
    sheet.protection.autoFilter = False
    sheet.protection.formatColumns = False
    sheet.protection.formatRows = False

wb.move_sheet('Summary', offset=0)
wb.active = 0
wb._sheets = [wb['Test plan'], wb['Tester details'], wb['Test cases'], wb['New bugs'], wb['Summary']]
wb.active = 0
wb.save(OUT)
print(len(cases), 'test cases,', len(areas), 'areas')
