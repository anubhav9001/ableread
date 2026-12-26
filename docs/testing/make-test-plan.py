"""AbleRead 0.16.0 test plan and test cases workbook."""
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
    ('h1', 'AbleRead by Saksham 0.16.0: test plan'),
    ('p', 'Prepared by', 'Anubhav Mitra, Saksham'),
    ('p', 'Version under test', 'AbleRead by Saksham 0.16.0 (Android build 35), 25 December 2026'),
    ('p', 'Please return by', 'Monday 4 January 2027, or tell us if you need longer'),
    ('h2', '1. Purpose'),
    ('p', 'Why we test', 'This version changes how the app looks and how you use it: a new look, no reading modes to choose, a simpler My books, a user guide inside the app, and three tabs on Android. It also fixes the problems you reported in 0.15.1 (the RT rows). We need to know that you can still do everything you did before, with your screen reader, and that the new parts are clear. If you have not finished the 0.15.1 workbook, stop there and use this one instead: it includes the same test cases, brought up to date.'),
    ('h2', '2. What to test'),
    ('p', 'In scope', 'Installing over your version; how a book is read (narration, or the computer or phone voice); My books with the keyboard and with TalkBack; the format shown for each book; starting where you closed the app; the user guide; cancelling a download; adding a book you already have; equations and tables; the new look in light and dark; the fixes for your 0.15.1 reports; and everything from earlier versions: getting books, moving through a book, reading aloud, bookmarks, highlights, screen reader mode on Windows, TalkBack on Android, gestures, settings, eBraille, help and the app log.'),
    ('p', 'If you have little time', 'Do these first, in this order: INS (install), RT (the fixes for your reports), VC (how a book is read), then HB (My books) and the other green High rows. A short report on a few test cases is much more useful to us than none.'),
    ('p', 'Most important this time', 'Test cases marked "Yes" in the column "New in 0.16.0" (green rows): everything new or changed in this version. If a row that is not green passed for you in 0.15.0 or 0.15.1, you don\'t need to test it again: mark it Pass and write "passed in 0.15.1" (or 0.15.0).'),
    ('p', 'Not in scope', "Other app languages: App language offers only English for now, and the newest words are not translated yet. Known problems, listed in the release notes: Bluetooth braille displays with NVDA can be slow (a cable is faster), and voices installed only for a screen reader or other programs (SAPI 5) can't be used."),
    ('h2', '3. What you need'),
    ('p', 'Devices', 'A Windows 10 or 11 PC (64-bit), a Windows PC with an ARM processor if you have one, and/or an Android phone with Android 7 or later. You don\'t need all of them: test what you have.'),
    ('p', 'Files', 'From Reader tester builds / 0.16.0 (Saksham OneDrive) or Reader experimental app / 0.16.0 (DAISY SharePoint): AbleRead-Setup-0.16.0.exe (Windows), AbleRead-Setup-0.16.0-arm64.exe (Windows on ARM), AbleRead-0.16.0.apk (Android). If you installed the app from Google Play or the Microsoft Store, wait for the update there instead. Sample books are in the Sample books folder. For gestures: a phone, or a Windows PC with a touch screen or precision touchpad.'),
    ('p', 'Screen readers', 'NVDA (with and without the SentenceNav add-on if you use it), JAWS or Narrator on Windows; TalkBack on Android. Note which one you used on the "Tester details" sheet.'),
    ('p', 'Books', 'The sample books in the Sample books folder (Exercises, Languages and Structures samples, and an Urdu or Arabic book if you have one), at least one EPUB with headings and page numbers, one DAISY book (a Sugamya Pustakalaya DAISY book is ideal), and if you can, an eBraille book and a book with recorded narration. Sugamya Pustakalaya books work well: for example The Making of Modern South Africa has page numbers.'),
    ('h2', '4. How to fill in this workbook'),
    ('p', 'Step 1', 'Fill in the "Tester details" sheet: the yellow cells in column B.'),
    ('p', 'Step 2', 'Go to the "Test cases" sheet. Each row is one test. Read the columns Preconditions, Steps and Expected result, then do the steps.'),
    ('p', 'Step 3', 'In column "Result", choose one: Pass, Fail, Partly works, Blocked (couldn\'t try it because something else failed), Not tested, or Not applicable (for example an Android test when you only have Windows). The cell has a list: press Alt+Down Arrow to open it.'),
    ('p', 'Step 4', 'For anything that isn\'t Pass, write what happened in "What happened". If something went wrong, put the time in "Time (for the log)", so we can find that moment in the app log.'),
    ('p', 'Step 5', 'Found a problem that no test case covers, or something extra while doing a test? Write it on the "New bugs" sheet: one row per problem, with the steps, what happened and what you expected. If it came up during a test case, put that test\'s ID (for example SR-06) in "Found during test".'),
    ('p', 'Step 6', 'The "Summary" sheet counts your results and new bugs as you go. You don\'t need to fill it in.'),
    ('p', 'Step 7', 'Reply to the tester mail with this workbook and the app log attached. Windows: Help, Open log folder, attach reader.log (and reader.old.log if there is one). Android: Help, Copy the app log, then paste it into the mail.'),
    ('p', 'Yellow cells', 'Only the yellow cells are for you to fill in. Everything else (the test cases themselves, the green rows, this plan and the summary) is locked so it can\'t be changed by mistake. You can still move to and read every cell with your screen reader; if you try to type in a locked cell, Excel says the cell is protected.'),
    ('p', 'Green rows', 'New or changed in 0.16.0, or a fix for you to check. Please test these first. They are locked like the rest of the test text; only their yellow cells are for you.'),
    ('p', 'Screen reader tip', 'In Excel, each sheet\'s first row holds the column names, and the test cases and new bugs are Excel tables, so NVDA and JAWS read the column name as you move across a row. Ctrl+Home goes to the top; Ctrl+Down Arrow goes to the last row; Ctrl+Page Down and Ctrl+Page Up move between sheets. Every cell can be read with the arrow keys, locked or not.'),
    ('p', 'Kind of book or mode', 'The app no longer has reading modes to choose, so this column says what to test with. Text: a book with text only. Audio: a book with audio only. Text and audio: a book with both. Screen reader mode or Screen reader: with that mode on, or with your screen reader running. Any: any book.'),
    ('h2', '5. Example of a filled-in row'),
    ('p', 'Test case', 'SR-08: Next page in screen reader mode, paused'),
    ('p', 'Result', 'Fail'),
    ('p', 'What happened', 'Pressed Alt+Page Down on page 41. AbleRead said "Page 42, the hills were...", but NVDA read current line as "the river..." which is two lines further on.'),
    ('p', 'Time (for the log)', '10:42'),
    ('p', 'Notes', 'Book: Inner Engineering, Sugamya Pustakalaya DAISY. Happens every time.'),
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
    ('Date you tested', '', '28 December 2026'),
    ('Device and model', '', 'Surface Pro 7, ARM processor'),
    ('Windows or Android version', '', 'Windows 11 24H2'),
    ('AbleRead file you installed, or the store', '', 'AbleRead-Setup-0.16.0-arm64.exe'),
    ('Version shown in Help, About AbleRead (Android: end of the Help screen)', '', '0.16.0'),
    ('Version you installed over', '', 'AbleRead 0.15.1'),
    ('Screen reader and version', '', 'NVDA 2026.3.2'),
    ('Screen reader add-ons', '', 'SentenceNav'),
    ('Braille display, if any, and cable or Bluetooth', '', 'Orbit Reader 20, cable'),
    ('"Use the Windows text box" in Settings: on or off', '', 'On (the default)'),
    ('Books you tested with (title and format)', '', 'Inner Engineering (Sugamya Pustakalaya DAISY); Gitanjali (EPUB)'),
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
tc('INS-01', 'Install', W, 'Any', 'High', True, 'AbleRead 0.15.1 or earlier installed with the setup file, and closed.',
   '1. Run AbleRead-Setup-0.16.0.exe (on an ARM PC, AbleRead-Setup-0.16.0-arm64.exe).\n2. If Windows warns, choose More info, then Run anyway.\n3. Wait for it to finish.',
   'Installs without asking for administrator rights. The Start menu and desktop shortcuts are called AbleRead.')
tc('INS-02', 'Install', W, 'Any', 'High', True, 'INS-01 done.',
   '1. Open AbleRead from the Start menu.\n2. Listen to the window title.\n3. Open Help, About AbleRead.',
   'The window is called AbleRead, with the name of the screen or book before it. About says version 0.16.0.')
tc('INS-03', 'Install', W, 'Any', 'High', True, 'INS-01 done.',
   '1. Open My books (Ctrl+B).\n2. Open a book you were reading before.\n3. Open Bookmarks (Ctrl+Shift+B).',
   'All your books are listed. The book opens at the place you left it. Your bookmarks are still there.')
tc('INS-04', 'Install', W, 'Any', 'Medium', True, 'You were signed in to Sugamya Pustakalaya before the update.',
   '1. Open Online libraries (Ctrl+L) and choose Sugamya Pustakalaya.',
   'You are still signed in; no password is asked for.')
tc('INS-05', 'Install', W, 'Any', 'Medium', False, 'INS-01 done.',
   '1. Open Windows Settings, Apps, Installed apps.\n2. Search for AbleRead.',
   'The entry says 0.16.0. There is one entry, or two if you also installed the Microsoft Store version.')
tc('INS-06', 'Install', A, 'Any', 'High', True, "AbleRead 0.15.1 or earlier on the phone, installed from an APK file. (If you installed it from Google Play, mark this Not applicable and update it there: the APK can't be installed over the Google Play version.)",
   '1. Open AbleRead-0.16.0.apk and install it.\n2. If Play Protect warns, choose More details, then Install anyway.\n3. Open the app.',
   'It installs over the old version (no second app). Your books, places and bookmarks are kept.')
tc('INS-07', 'Install', A, 'Any', 'High', True, 'INS-06 done.',
   '1. Open AbleRead.\n2. On My books, open Help (at the top), Reading commands, and go to the end.',
   'The version shown is 0.16.0 (build 35).')
tc('INS-08', 'Install', BOTH, 'Any', 'Low', False, 'A sighted helper, if available.',
   '1. Ask a sighted helper to look at the app icon on the desktop, taskbar or home screen.',
   'The icon is a dark blue square with a white open book shaped like the letter A, braille dots, print lines, an amber dot and sound waves.')

# New in 0.16.0
tc('VC-01', 'How a book is read', BOTH, 'Text and audio', 'High', True, 'A book with text and recorded narration, part way through. The sample book will do.',
   "1. Play the narration.\n2. Turn on Windows voice instead of narration (Ctrl+Shift+V, or the checkbox in the player). Android: the Phone's voice checkbox under Play.\n3. Play, then turn it off and play again.",
   'With it on, the computer or phone voice reads the text and the narration is not heard. With it off, the narration is back. Your place stays the same each time.')
tc('VC-02', 'How a book is read', BOTH, 'Text and audio', 'Medium', True, 'VC-01 done, with the checkbox left on.',
   '1. Close the book and open another book with text and audio.\n2. Go back to the first book.',
   'The first book still uses the computer or phone voice; the other one plays its narration.')
tc('VC-03', 'How a book is read', BOTH, 'Any', 'High', True, 'Books you know well.',
   'Read for 15 minutes the way you usually do, without looking for reading modes.',
   'You can do everything you did before the modes were removed. If you missed a mode, please write what you wanted to do.')
tc('HB-01', 'My books: new features', BOTH, 'Any', 'High', True, 'Books of several kinds: EPUB, DAISY 2.02 or DAISY 3, with and without narration.',
   "1. In My books, move through the books and listen to each one.\n2. Open a book's Book details.\n3. Open the book, then Book information.",
   'Each book says its format (EPUB, DAISY 2.02, DAISY 3 or eBraille) and what it has: text only, audio only, or full text and full audio. It is right for each book, and the same in all three places.')
tc('HB-02', 'My books: new features', BOTH, 'Any', 'High', True, 'A book part way through.',
   '1. Close the book and look at the top of My books.\n2. Choose Continue reading.',
   'The book you read last comes first, under Continue reading, with how far you have read. It is listed only once. Continue reading opens it at your place.')
tc('HB-03', 'My books: new features', BOTH, 'Any', 'High', True, '"Open the last book" turned on in Settings (Windows: General; Android: Starting the app).',
   '1. Open a book, and close AbleRead while in the book. Open AbleRead again.\n2. Go to My books, and close AbleRead there. Open it again.',
   'The first time it opens in the book, at your place. The second time it opens in My books.')
tc('HB-04', 'My books: new features', BOTH, 'Any', 'High', True, 'A book already in My books, and its file.',
   '1. Add the same book again (Windows: Ctrl+O; Android: Add book).\n2. Try each button: Open my copy, Add another copy, Cancel.\n3. If you can, download a book again from an online library.',
   'AbleRead says you already have the book, and asks. Open my copy opens yours at your place. Add another copy adds a second one. Cancel adds nothing.')
tc('HB-05', 'My books: new features', BOTH, 'Any', 'Medium', True, 'Internet connection.',
   '1. In an online library, start downloading a large book.\n2. Choose Cancel download, under the progress bar.\n3. Download it again and let it finish.',
   'The progress is announced. Cancel stops the download and says so; nothing is added to My books. The second download works and the book opens.')
tc('HB-06', 'My books: new features', W, 'Any', 'Medium', True, 'A book opened from a file on your computer, part way through, with a tag.',
   '1. Close the book and AbleRead.\n2. Rename the file or move it to another folder.\n3. Open it with Ctrl+O.',
   'The book opens at your place, and its tag and progress are kept.')
tc('HB-07', 'My books: new features', A, 'Any', 'High', True, 'TalkBack on.',
   '1. Move to the three tabs at the bottom: My books, Libraries, Settings. Open each, and press Back.\n2. In My books, move to the search box.\n3. Open a book and come back.',
   'Each tab is read with its name and whether it is chosen. Back returns to My books. The search box is called Search My books. Coming back does not open the keyboard.')
tc('UG-01', 'User guide', BOTH, 'Any', 'High', True, 'AbleRead open, with a book part way through.',
   '1. Open the user guide (Windows: Help menu, User guide; Android: Help at the top of My books, User guide).\n2. Move by heading and read a chapter about something you use.\n3. Go back to your own book.',
   'The guide opens as a book, for your device (Windows or Android). What it says matches the app. It is not listed in My books, and your own book is where you left it. Please write down anything wrong or hard to follow.')
tc('MT-01', 'Tables and equations', A, 'Screen reader', 'High', True, 'TalkBack on, screen reader mode on. The sample book, or another book with tables and equations.',
   '1. Read a table by swiping.\n2. Open the table from the line that starts with "Table", and close it.\n3. Read an equation.',
   'The table starts with its size; each row is one item, with column names before the cells, then "End of table". The equation is read in words.')
tc('MT-02', 'Tables and equations', A, 'Any', 'High', True, 'TalkBack on. A long book.',
   '1. Start reading aloud, then pause.\n2. Touch or swipe to the book text.\n3. Swipe through several paragraphs.',
   'TalkBack answers promptly when it reaches the book text, without a long wait. If it is slow, please write the book and about how many seconds.')
tc('LK-01', 'New look', BOTH, 'Any', 'High', True, 'Low vision, or a sighted helper.',
   "1. Settings: choose the light app theme, then dark (Windows: General; Android: Appearance).\n2. Look at My books, the book, Settings and an online library in each.\n3. Make the app or the phone's text larger (Windows: Ctrl+Plus; Android: the phone's font size) and look again.",
   'Text and buttons are easy to see in both themes. Nothing is cut off or on top of something else when the text is large. You can see which button has the focus.')
tc('LK-02', 'New look', A, 'Any', 'Medium', True, 'Low vision, or a sighted helper.',
   'Open a long window, such as Sort and filter or Book details.',
   'A scroll bar shows that there is more below, and you can scroll to the end.')
tc('BR-01', 'Braille display', W, 'Any', 'High', True, 'A braille display with NVDA or JAWS, connected by cable. If you can, also by Bluetooth.',
   '1. Read a few pages with the display only, first with screen reader mode off, then on.\n2. Close AbleRead completely, and open the book again.\n3. If you have Bluetooth, read a page that way too.',
   'The display follows as you read, and the book opens where your fingers stopped. Known problem: Bluetooth can be slow. Please write how slow, and whether Word or Notepad is slow in the same way.')

# Getting books
tc('BK-01', 'Getting books', BOTH, 'Any', 'High', False, 'An EPUB file on your device.',
   'Windows: Open book (Ctrl+O). Android: Add book. Choose the EPUB.',
   'The book opens and AbleRead says its title.')
tc('BK-02', 'Getting books', BOTH, 'Any', 'High', False, 'A zipped DAISY 2.02 or DAISY 3 book on your device.',
   'Open the DAISY zip file as in BK-01.',
   'The book opens. A book with recorded narration plays it when you choose Play.')
tc('BK-03', 'Getting books', BOTH, 'Any', 'Medium', False, 'Internet connection.',
   '1. Online libraries (Windows: Ctrl+L; Android: the Libraries tab), choose Project Gutenberg.\n2. Search for a title, for example Gitanjali.\n3. Choose a book, then Download and open.',
   'Search results are read clearly. The book downloads, appears in My books and opens.')
tc('BK-04', 'Getting books', BOTH, 'Any', 'High', False, 'A Sugamya Pustakalaya account.',
   '1. Online libraries (Android: the Libraries tab), choose Sugamya Pustakalaya.\n2. Sign in.\n3. Search by title or author, and open a book\'s details.',
   'Sign-in works. Results and book details are read clearly.')
tc('BK-05', 'Getting books', BOTH, 'Any', 'High', False, 'BK-04 done.',
   '1. On a book in DAISY or EPUB format, choose Ask for this book.\n2. Later (it can take hours), open My download requests and choose the book.',
   'The request is accepted. When ready, the book downloads with progress announced, appears in My books and opens.')
tc('BK-06', 'Getting books', BOTH, 'Any', 'Medium', False, 'At least two books in My books.',
   '1. Open My books.\n2. Find a book and remove it (Android: More options, Remove from phone).',
   'The book is removed; the others stay.')
tc('MB-01', 'My books: find and organise', BOTH, 'Any', 'High', False, 'Five or more books in My books, from more than one place.',
   '1. Open My books.\n2. Windows: press the Search, sort and filter button above the books.\n3. Type part of a title or author in Search My books, and stop typing.\n4. Clear the search.',
   'After you stop typing, the screen reader says how many books match ("2 of 8 books shown"). Only matching books are listed. Clearing shows them all again.')
tc('MB-02', 'My books: find and organise', BOTH, 'Any', 'High', False, 'MB-01 done.',
   '1. Open Search, sort and filter (Android: Sort and filter).\n2. Sort by title, then author, then date added, then last read.\n3. Filter by a format, then a source, then Finished.\n4. Clear search and filters.',
   'The order changes each time. Each filter shows only the matching books, and the number shown is said. All books come back.')
tc('MB-03', 'My books: find and organise', BOTH, 'Any', 'High', False, 'MB-01 done.',
   '1. On a book, choose Tags (Windows: the buttons after the list; Android: More options, Tags).\n2. Type two new tags separated by a comma, and Save.\n3. Give a second book one of those tags.\n4. Filter by that tag.',
   "The tags are saved and read in the book's line. The Tag filter lists them, and shows just the two books.")
tc('MB-04', 'My books: find and organise', BOTH, 'Any', 'Medium', False, 'MB-01 done.',
   '1. On a book, choose Book details (Windows: Alt+Enter; Android: More options, Book details).\n2. Read every line, then close it.',
   'Title, author, language, format, source, dates, tags, finished, and the book\'s accessibility information (or that it has none) are read clearly. Focus returns to the same book.')
tc('MB-05', 'My books: find and organise', BOTH, 'Any', 'Medium', False, 'A short book, such as the sample book.',
   '1. Read the book aloud to its end.\n2. Open My books.\n3. On another book, choose Mark as finished, then Mark as not finished.',
   'The book read to the end says "finished". Marking another book finished and not finished is said, and the focus stays where it was.')
tc('MB-06', 'My books: find and organise', W, 'Text', 'High', True, 'Five or more books in My books. NVDA, JAWS or Narrator.',
   '1. Open My books (Ctrl+B).\n2. Use Up, Down, Home, End, Page Up and Page Down. Keep pressing Up at the first book and Down at the last.\n3. Type the first letters of a title.\n4. Press Tab, and use Left and Right on the buttons. Press Down.\n5. Press Shift+Tab a few times. Press Alt, then Escape.',
   'You start on a book. The arrow keys never leave the list of books. Letters go to a title. Tab goes to the buttons for the book you were on; Down brings you back to the books. Shift+Tab goes to Search, sort and filter, then the toolbar. Alt goes to the menu bar.')
tc('MB-07', 'My books: find and organise', BOTH, 'Display', 'Medium', False, 'Books with covers (for example EPUB books from a publisher).',
   '1. Choose Show as grid with covers (Windows: Search, sort and filter, Show as).\n2. Move through the grid, open a book, and come back.\n3. Close and open AbleRead again.',
   "Covers show where the book has one; others show their format. Screen readers still read each book's title and details. The grid view, search, sort and filters are remembered.")
tc('BK-07', 'Getting books', BOTH, 'Any', 'Medium', False, 'A book open, part way through.',
   '1. Close the book (Windows: Ctrl+W; Android: Back, or More reading options, Close book).\n2. Open it again from My books.',
   'You return to My books. The book reopens at the same place.')

# How a book is read, and reading aloud
tc('MD-01', 'How a book is read', BOTH, 'Text', 'High', True, 'A book with text only (most EPUB books).',
   '1. Open the book and play (Windows: Ctrl+Space).\n2. Pause after a few sentences.',
   "The computer or phone voice reads from your place, and pauses straight away. You didn't have to choose a mode.")
tc('MD-02', 'How a book is read', BOTH, 'Audio', 'High', True, 'A DAISY book with audio only.',
   '1. Open the book.\n2. Play, then pause.',
   "The recorded narration plays. There is no text; the book's cover and title are shown.")
tc('MD-03', 'How a book is read', BOTH, 'Text and audio', 'High', True, 'A book with text and recorded narration (the sample book is one).',
   '1. Open the book.\n2. Play.',
   'The narration plays and the phrase being read is highlighted in the text.')
tc('MD-04', 'How a book is read', BOTH, 'Any', 'Medium', True, 'A book with text only, then one with audio only.',
   "1. Find the voice checkbox (Windows: Windows voice instead of narration, in the player and the Reading menu; Android: Phone's voice, under Play).\n2. Windows: also press Ctrl+Shift+V, then Ctrl+1, Ctrl+2 and Ctrl+3.",
   'The checkbox is dimmed in both books, and the screen reader says it is unavailable. None of the four shortcuts changes anything.')
tc('MD-05', 'How a book is read', BOTH, 'Text', 'Medium', False, 'Reading aloud.',
   'Windows: Faster (Ctrl+]) and Slower (Ctrl+[). Android: the speed button, the last one under Play.',
   'The speed changes, and the new speed is announced (Windows).')

# Navigation in Text mode
tc('NV-01', 'Navigation', BOTH, 'Text', 'High', False, 'A book with text open, paused.',
   'Next and previous phrase (Windows: Alt+Right, Alt+Left; Android: the Next phrase and Previous phrase buttons).',
   'Each press moves one phrase and reads it.')
tc('NV-02', 'Navigation', BOTH, 'Text', 'High', False, 'A book with headings open.',
   'Next and previous heading (Windows: Alt+Shift+Down, Alt+Shift+Up, or Alt+Down, Alt+Up without SentenceNav; Android: the heading buttons).',
   'Each press moves to the next or previous heading and reads it. At the end it says "No next heading".')
tc('NV-03', 'Navigation', BOTH, 'Text', 'High', False, 'A book with page numbers open.',
   'Next and previous page (Windows: Alt+Page Down, Alt+Page Up; Android: More reading options).',
   'Each press moves one printed page and says the page number.')
tc('NV-04', 'Navigation', BOTH, 'Text', 'High', False, 'A book with a table of contents open.',
   'Next and previous section (Windows: Ctrl+Page Down, Ctrl+Page Up; Android: More reading options).',
   'Moves to the next section at the same level of the contents, skipping sub-sections, and says its name.')
tc('NV-05', 'Navigation', BOTH, 'Text', 'High', False, 'A book with page numbers open.',
   '1. Go to page (Windows: Ctrl+G).\n2. Type a page number and press Enter.',
   'You arrive at that page and hear its first words. A page that doesn\'t exist says "Page ... not found".')
tc('NV-06', 'Navigation', BOTH, 'Text', 'High', False, 'A book with a table of contents open.',
   '1. Table of contents (Windows: Ctrl+T; Android: Contents).\n2. Move with Up and Down; Right and Left open and close parts; a letter jumps to an entry.\n3. Press Enter on an entry.',
   'The current entry is marked. Enter goes to that place in the book and puts you in the text there.')
tc('NV-07', 'Navigation', BOTH, 'Text', 'Medium', False, 'A book with several heading levels.',
   '1. Set Heading depth to level 1 only (Settings, or Navigate menu on Windows).\n2. Use Next heading.',
   'Next heading stops only at level 1 headings (chapters).')
tc('NV-08', 'Navigation', BOTH, 'Text', 'Medium', False, 'A book open.',
   '1. Jump somewhere (Go to page, the contents, or a link).\n2. Go back (Windows: Backspace in the text).\n3. Go forward (Windows: Shift+Backspace).',
   'Go back returns to where you were before the jump; Go forward returns to the jump.')
tc('NV-09', 'Navigation', BOTH, 'Text', 'High', False, 'A book open.',
   '1. Add bookmark (Windows: Ctrl+D), keep or change the suggested name.\n2. Move elsewhere.\n3. Bookmarks (Windows: Ctrl+Shift+B), choose the bookmark.',
   'The bookmark is saved with a name. Choosing it returns to that exact place.')
tc('NV-10', 'Navigation', BOTH, 'Any', 'Medium', False, 'A book open.',
   'Where am I (Windows: Ctrl+I) and Book information (Windows: Ctrl+Shift+I).',
   'Where am I gives the contents entry, heading, page and how far through the book. Book information gives title, author, format and more.')
tc('NV-11', 'Navigation', BOTH, 'Text', 'High', False, 'A book with text, reading aloud.',
   'While the voice reads, use next phrase, next heading, next page, next section and Go to page.',
   'Each command moves the voice to the new place, every time, without stopping.')
tc('NV-12', 'Navigation', BOTH, 'Text', 'High', False, 'A book open.',
   '1. Select a few words, then Add highlight or note (Windows: Ctrl+H; Android: More reading options). Choose a colour and type a note.\n2. With nothing selected, Add highlight or note again, in another colour.\n3. Close the book and open it again.\n4. Highlights and notes (Windows: Ctrl+Shift+H), choose the first highlight.',
   'Both highlights show in their colours, with a line under them; the second covers the whole paragraph. They are still there after reopening. The list gives each colour, its words and note, in book order; choosing one goes there and says its colour and note.')
tc('NV-14', 'Navigation', BOTH, 'Text', 'High', False, 'A book with exercises (answer boxes, tick boxes, choices).',
   '1. Type an answer in a box, tick a tick box and pick a choice.\n2. Close the book and open it again.\n3. Windows: turn on screen reader mode; press E and Shift+E, and Enter on a box, a tick box and a choice.\n4. Read aloud a paragraph with a field in it.',
   'The screen reader says each field\'s name (its label or question) and kind. The answers are still there after reopening. In screen reader mode, E says each field and its answer, Enter opens a box to answer in, ticks a tick box and picks a choice, and the formatted view shows the same answers. Read aloud says the field and its answer. No buttons or hidden fields from the book show.')
tc('NV-13', 'Navigation', BOTH, 'Text', 'Medium', False, 'A book with two or more highlights.',
   '1. Windows: F8 and Shift+F8. Both: Where am I at a highlight.\n2. In Highlights and notes, change a colour or note, delete one, and show one colour only.\n3. Turn Show highlights off (Windows: View menu; Android: the switch on the Highlights screen), then on.\n4. Export, as a web page and as a text file, and open the file.',
   'F8 goes to each highlight in turn and reads it with its note. Where am I says the highlight here. Changes show at once in the text. Hidden highlights lose their colours but stay in the list. The exported file has a heading for each highlight, its words and its note.')

# Book sync, Text mode
tc('SY-01', 'Sync with screen reader', BOTH, 'Text', 'High', False, 'Screen reader running. A book with text open.',
   '1. Play.\n2. Pause after a paragraph or two.\n3. Read on with your screen reader (NVDA: Down Arrow or say all; TalkBack: swipe right).',
   'The screen reader goes on from where the voice stopped.')
tc('SY-02', 'Sync with screen reader', BOTH, 'Text', 'High', False, 'NVDA: Settings, Browse mode, "Automatically set system focus to focusable elements" turned on.',
   '1. Move through the book with your screen reader.\n2. Press Play (Windows: Ctrl+Space).',
   'The voice starts at the paragraph where the screen reader was.')
tc('SY-03', 'Sync with screen reader', BOTH, 'Text', 'High', False, 'A book open.',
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
tc('SR-05', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', False, 'Screen reader mode on, paused.',
   '1. Press H (or Shift+H) once or twice.\n2. Straight away, without any arrow key, press Ctrl+Space.',
   'The voice starts at the heading you moved to (in 0.12.1 it started at the old place until you pressed an arrow key).')
tc('SR-06', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', False, 'Screen reader mode on, reading aloud.',
   '1. While the voice reads, press H, then Shift+H.\n2. Pause (Ctrl+Space) and read the current line with your screen reader (NVDA: NVDA+Up Arrow).',
   'The voice jumps to each heading and reads on from there. After pausing, the screen reader is at the place the voice reached.')
tc('SR-07', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', False, 'Screen reader mode on, reading aloud, a book with a table of contents.',
   '1. While the voice reads, press Ctrl+Page Down, then Ctrl+Page Up.\n2. Without stopping, read the current line with your screen reader.\n3. Pause and read on with the screen reader.',
   'The voice moves to the next or previous section. The screen reader\'s cursor is at the same place straight away, without stopping and starting reading aloud.')
tc('SR-08', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', False, 'Screen reader mode on, paused, a book with page numbers.',
   '1. Press Alt+Page Down a few times, then Alt+Page Up.\n2. After each, read the current line, then press Down Arrow.',
   'AbleRead says "Page n" and the text from where the page starts. Reading the current line gives that same text; it isn\'t two or three lines further on (as it was in 0.12.1).')
tc('SR-09', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', False, 'Screen reader mode on, reading aloud, a book with page numbers.',
   '1. While the voice reads, press Alt+Page Down.\n2. Pause and read the current line.',
   'AbleRead says the page number; the voice goes on from the new page. After pausing, the screen reader is where the voice stopped.')
tc('SR-10', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', False, 'Screen reader mode on, reading aloud.',
   '1. Press Ctrl+T.\n2. Choose another chapter with the arrow keys and press Enter.\n3. Read the current line with your screen reader.',
   'The voice moves to that chapter. Focus returns to the book text, and the screen reader is at the chapter the voice is reading.')
tc('SR-11', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', False, 'Screen reader mode on, reading aloud.',
   '1. Press Ctrl+T.\n2. Press Escape without choosing an entry.\n3. Read the current line.',
   'Focus returns to the book text, at the place the voice is reading (not an earlier place).')
tc('SR-12', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', False, 'Screen reader mode on, a bookmark saved elsewhere in the book, reading aloud.',
   '1. While the voice reads, open Bookmarks (Ctrl+Shift+B) and choose the bookmark.',
   'AbleRead says the bookmark. The voice moves to the bookmark and reads from there. The screen reader is at the bookmark too.')
tc('SR-13', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', False, 'Screen reader mode on, reading aloud, a book with page numbers.',
   '1. While the voice reads, press Ctrl+G, type a page number, Enter.\n2. Pause and read the current line.',
   'The voice and the screen reader both move to that page (this worked in 0.12.1; check it still does).')
tc('SR-14', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', False, 'Screen reader mode on, reading aloud.',
   '1. Press Alt+Right and Alt+Left a few times.\n2. Pause and read on with the screen reader.',
   'The voice moves phrase by phrase. After pausing, the screen reader goes on from where the voice stopped (this worked in 0.12.1; check it still does).')
tc('SR-15', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', False, 'Screen reader mode on.',
   '1. Press Ctrl+Space and listen for a minute without touching the keyboard.\n2. In "What happened", write which one you hear.',
   'Only the voice reads the book. The screen reader stays quiet, apart from short messages such as a heading\'s name. Please write either "screen reader reads over the voice" or "only the voice is heard".')
tc('SR-16', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'High', False, 'Screen reader mode on.',
   'For about 20 minutes, mix reading aloud with reading by screen reader the way you really read: pause, read on, jump by heading and page, play again.',
   'Every command keeps working, every time. If one stops, write the time.')
tc('SR-17', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'Medium', False, 'Screen reader mode on.',
   '1. Settings (Ctrl+Comma), turn off "Use the Windows text box", close Settings.\n2. Repeat SR-05 and SR-06.\n3. Turn the setting back on.',
   'Both work the same with the setting off as with it on.')
tc('SR-18', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'Medium', False, 'Narrator running (Windows+Ctrl+Enter), screen reader mode on.',
   'Read with the arrow keys, H and Shift+H, and the full stop key.',
   'Narrator reads each line and heading. Known limit: Narrator doesn\'t hear AbleRead\'s other messages in the book text.')
tc('SR-19', 'Screen reader mode (Windows)', W, 'Screen reader mode', 'Medium', False, 'Screen reader mode on, part way through a book.',
   'Press Ctrl+Shift+R to turn screen reader mode off, then on again.',
   'Off: the book is shown formatted, at the same place. On: the cursor returns to the same place.')

# Android, TalkBack
tc('TB-01', 'TalkBack (Android)', A, 'Screen reader', 'High', True, 'TalkBack on. A book open.',
   '1. More reading options, Screen reader mode.\n2. Read straight through with swipes or "Read from next item".',
   'The whole book reads as one page, from chapter to chapter, without pressing buttons.')
tc('TB-02', 'TalkBack (Android)', A, 'Screen reader', 'Medium', True, 'TB-01 done.',
   '1. Use TalkBack reading controls: Headings, Links, Lines, Paragraphs.\n2. With Lines chosen, swipe down through a long paragraph, in and out of screen reader mode.',
   'Each control moves through the book. Links take you to their target. Lines reads one line at a time within the paragraph, not the whole paragraph.')
tc('TB-03', 'TalkBack (Android)', A, 'Any', 'High', False, 'TalkBack on. A book open.',
   '1. Read some way with TalkBack.\n2. Close the book and open it again.\n3. Press Play.',
   'TalkBack starts at the paragraph you reached. Play reads aloud from there.')
tc('TB-04', 'TalkBack (Android)', A, 'Text', 'High', False, 'TalkBack on. A book with text open.',
   '1. Play.\n2. Pause.\n3. Swipe right to read on with TalkBack.',
   'TalkBack goes on from where the voice stopped.')
tc('TB-05', 'TalkBack (Android)', A, 'Text', 'Medium', False, 'TalkBack on.',
   'Press Next phrase and Next heading several times.',
   'TalkBack stays on the button and reads the new text, so you can press it again.')
tc('TB-06', 'TalkBack (Android)', A, 'Any', 'High', True, 'TalkBack on.',
   'Move through every screen: the three tabs (My books, Libraries, Settings), the book, Contents, More reading options, Help and the user guide.',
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
tc('EB-03', 'eBraille and maths', W, 'Screen reader mode', 'High', True, "NVDA or JAWS. The sample book's maths chapter, or another book with equations. Screen reader mode on.",
   '1. Press M to move to an equation, then Enter.\n2. Read with the arrow keys.\n3. Press Tab to go to the equation as drawn. With NVDA, press Enter and explore it with the arrow keys, then Escape.\n4. Press Escape to close the window.',
   'The window opens on the equation in words, and the arrow keys read it. Tab goes to the drawn equation, which the screen reader reads and can explore part by part. Escape returns you to the same place in the book.')

# Keyboard, help and logs
# New in 0.14.0: right-to-left languages, reading aloud, a voice for each language, the screen off
tc('RL-01', 'Right-to-left languages', BOTH, 'Text', 'High', False, 'An Urdu, Arabic or Persian book (for example from Sugamya Pustakalaya).',
   '1. Open the book.\n2. Look at, or read with your screen reader, a few paragraphs and the contents.\n3. Turn on screen reader mode (Windows: Ctrl+Shift+R; Android: More reading options) and read a few lines.',
   'Lines start on the right and read from right to left, with punctuation and numbers in the right places, with screen reader mode on and off. The screen reader reads the text in its language (Urdu, not English). Titles and contents entries line up on the right.')
tc('RL-02', 'Right-to-left languages', BOTH, 'Text', 'Medium', False, 'An English book with an Urdu or Arabic passage, or an Urdu book with English passages.',
   '1. Find a paragraph in the other language.\n2. Read it, and read it aloud with Play.',
   'Each paragraph lines up by its own language: English on the left, Urdu on the right. Read aloud uses a voice for each.')
tc('RA-01', 'Reading aloud', BOTH, 'Text', 'High', False, 'A book open.',
   '1. Set a sleep timer of 5 minutes (Windows: Playback, Sleep timer or Ctrl+Shift+S; Android: More reading options, Sleep timer).\n2. Press Play.\n3. Ask Where am I? after a minute.\n4. Wait for the timer to end.',
   'Where am I? says how long is left. Reading stops after 5 minutes.')
tc('RA-02', 'Reading aloud', BOTH, 'Audio', 'High', False, 'A book with recorded narration (Sugamya Pustakalaya DAISY audio book).',
   '1. Play.\n2. Skip forward and Skip back (Windows: Alt+Shift+Right and Alt+Shift+Left; Android: More reading options, and the lock screen or headphone buttons).\n3. In Settings, change how far Skip moves, and skip again.',
   'Each skip moves the narration by the seconds chosen (10 to start with), forward or back.')
tc('RA-03', 'Reading aloud', BOTH, 'Any', 'Medium', False, 'A book open.',
   '1. Go to time or percentage (Windows: Ctrl+Shift+G; Android: More reading options).\n2. Type 50 and go.\n3. In a book with recorded narration, type a time such as 1:30 and go.',
   '50 goes halfway through the book. The time goes to that point in the narration.')
tc('RA-04', 'Reading aloud', BOTH, 'Text', 'Medium', False, 'A book with page numbers, notes or pictures (Structures sample).',
   '1. In Settings, turn off reading page numbers, notes, sidebars and picture descriptions.\n2. Play through the parts that have them.\n3. Turn them back on and play again.',
   'With the settings off, those parts are left out of reading aloud and Next and Previous phrase step over them. With them on, they are read ("Picture: ...").')
tc('RA-05', 'Reading aloud', BOTH, 'Text', 'Medium', False, 'A book with a table or list (Structures sample).',
   '1. Go into the table or list.\n2. Step out of it (Windows: Ctrl+Shift+E; Android: More reading options).\n3. Select a few words and choose Read selected text (Windows: Ctrl+Shift+Space; Android: More reading options).',
   'Step out goes to what follows the table or list. Read selected text reads only the words selected, then stops.')
tc('RA-06', 'Reading aloud', BOTH, 'Text', 'High', False, 'Voice set to Automatic in Settings. The Languages sample, or a Hindi book with English in it. Windows: a Hindi voice added (Windows Settings, Time and language, Speech).',
   '1. Play through paragraphs in different languages.\n2. On Windows, remove or don\'t add the Hindi voice and play a Hindi passage.',
   'Each passage is read by a voice for its language: Hindi by a Hindi voice, English by an English one. With no Hindi voice, AbleRead says how to add one.')
tc('RA-07', 'Reading aloud', A, 'Any', 'High', False, 'A book open.',
   '1. Press Play.\n2. Lock the phone, then unlock it. Switch to another app and back.\n3. On the lock screen and in the notification, use Pause, Play, and Skip back and forward.\n4. With headphones, press their play button. Unplug them while reading.',
   "Reading goes on with the screen locked and in another app. The lock-screen, notification and headphone buttons work; with the phone's voice, Previous and Next phrase take the place of Skip. Reading pauses when the headphones are unplugged and for a phone call.")

# Fixes for testers' reports in 0.14.0
tc('FX-01', 'Fixes for your reports', A, 'Screen reader', 'High', False, 'TalkBack on. A book with text open, screen reader mode off.',
   '1. Add a bookmark (More reading options, Add bookmark), and choose Add.\n2. Go to another part of the book, then open Bookmarks and choose the bookmark.',
   'After adding the bookmark, and after choosing it, TalkBack goes to the bookmarked text, not to the buttons at the top.')
tc('FX-02', 'Fixes for your reports', A, 'Any', 'High', False, 'TalkBack on.',
   '1. The Libraries tab, Sugamya Pustakalaya, Sign in.\n2. Swipe through the fields and buttons.\n3. Do the same in Settings, Settings Display, and Help.',
   'Each field and button is read with its name only: no "in list" and no number after it.')
tc('FX-03', 'Fixes for your reports', W, 'Any', 'High', True, 'AbleRead open with a book.',
   '1. Open My books, Online libraries, Settings and Help (F1, and again from the Help menu) in turn, and close each.\n2. On each, read the window title (NVDA: Insert+T; JAWS: Insert+T; Narrator: Narrator+T).',
   'The title names the screen shown: "My books - AbleRead", "Settings - AbleRead", "Reading commands - AbleRead" and so on, and the book\'s title again when you are back in the book. If you hear only "AbleRead", please write which screen, and how you opened it. (Issue 45)')
tc('FX-04', 'Fixes for your reports', W, 'Text', 'High', False, 'Two or more books in My books.',
   '1. Open a book.\n2. Open My books (Ctrl+B) and open another book.\n3. Do it again, back to the first book.',
   'Each time, the screen reader starts in the book text at the place you left it, not at the end of the window.')

# Fixes for testers' 0.15.0 and 0.15.1 reports
tc('RT-01', 'Fixes to check again', BOTH, 'Audio', 'High', True, 'An audio-only DAISY book with long recordings (for example Turning Point).',
   '1. Play for at least 20 seconds into a recording.\n2. Pause, wait, then Play. Do it a few times.\n3. Windows: press Ctrl+T to go to the contents list, and press Ctrl+Space there to pause and play.',
   'Play carries on from where you paused, not from the start of the recording, also when the contents list has the focus. Each key press pauses or plays once. (Issues 43 and 46)')
tc('RT-02', 'Fixes to check again', W, 'Screen reader', 'High', False, 'Screen reader mode on. NVDA or JAWS. A book with a contents list.',
   '1. Press Play and let it read for a while.\n2. Press Ctrl+T, then Escape.\n3. Read the current line (NVDA: Insert+Up Arrow).',
   'The cursor is on the phrase being read, not where reading started, and reading goes on. (Issue 44, SR-11)')
tc('RT-03', 'Fixes to check again', W, 'Screen reader', 'High', False, 'Screen reader mode on. The Arabic sample books (The Fruit of Conflict, Sanaa in Space).',
   '1. Move through the headings and picture descriptions.\n2. Look at which side they are on, or check with the screen reader\'s alignment.',
   'Every Arabic heading and picture description is on the right, like the rest of the text. (Issues 36 and 42)')
tc('RT-04', 'Fixes to check again', W, 'Screen reader', 'High', True, 'Screen reader mode on. A precision touchpad.',
   '1. Settings, Navigation: check that touch gestures are on.\n2. With screen reader mode off, swipe sideways with two fingers on the book text.\n3. Turn screen reader mode on and do the same. Note the time and send the log.',
   'Each swipe moves one step, with screen reader mode off and on. We are not sure this is fixed: please write which of the two works. (Issue 38)')
tc('RT-05', 'Fixes to check again', W, 'Any', 'High', False, 'A book open. NVDA.',
   '1. Open Settings and move to a check box.\n2. Press Ctrl+Space.\n3. Close Settings, and press Play in screen reader mode.',
   'Ctrl+Space plays or pauses without ticking the check box. When Play starts, NVDA does not read the phrase over the voice. (Issues 39 and 40)')
tc('RT-06', 'Fixes to check again', W, 'Text', 'High', False, 'A book open part way through a chapter.',
   '1. In a book with text and audio, turn Windows voice instead of narration on and off (Ctrl+Shift+V), and screen reader mode on and off.\n2. Press Play.',
   'The place stays where it was each time; Play starts there, not at the start of the chapter. (Issue 41)')
tc('RT-07', 'Fixes to check again', W, 'Text', 'Medium', False, 'Settings, Display: Highlight while reading aloud, By word.',
   '1. Play a book with the device voice.\n2. Change a display setting (text size), and Play again.\n3. Close and reopen the book, and Play again.',
   'The word being read is highlighted every time.')
tc('RT-08', 'Fixes to check again', BOTH, 'Any', 'Medium', False, 'A book without page numbers (for example A Python Data Analyst\'s Toolkit). Windows: toolbar with icons only (Settings).',
   '1. Windows: press Ctrl+Page Down, then Tab through the toolbar buttons with NVDA.\n2. Android: in More reading options, choose Next page; or set swipes to move by page and swipe.',
   'It says "This book has no page numbers." On Windows, each toolbar button is read once, not twice.')
tc('RT-09', 'Fixes to check again', BOTH, 'Any', 'High', False, 'Signed in or not. Sugamya Pustakalaya open.',
   '1. Choose Books by language, then Hindi.\n2. Open Filters (Android: the Filters button at the top; Windows: below the list), tick one format, for example DAISY audio, and choose Show books.\n3. Open Popular books, open Filters, and tick a language.',
   'Each list shows only books in the ticked languages and formats, and says how many were found. The Filters lists say how many books of each language or format are in the list.')
tc('RT-10', 'Fixes to check again', W, 'Text', 'High', True, 'Books in English, if possible the one that gave the message in 0.15.1.',
   '1. Open the book and press Play.\n2. If AbleRead says there is no Windows voice for English, open Help, Open log folder, and find the line that starts with "Voices:".',
   'English is read aloud, with no message about a missing English voice. If the message still comes, please send the "Voices:" line and the book\'s title. (Issue 47)')

# New in 0.14.1: Start reading, online libraries, Settings tabs, Android menus
tc('ST-01', 'Start reading', W, 'Any', 'Medium', True, 'No books in My books (a new install, or all books removed). Otherwise mark it Not applicable.',
   '1. Open AbleRead.\n2. Move through the three choices with the arrow keys: Find a book in an online library, Open a book on this computer, Try a sample book.\n3. Choose Try a sample book, and play it.',
   'The three choices are read with their names, and each does what it says. The sample book opens, with text and recorded audio.')
tc('ST-02', 'Start reading', A, 'Any', 'High', True, 'AbleRead installed fresh, or all books removed from My books.',
   '1. Open My books.\n2. Swipe through: Add a book from this phone, Find a book in an online library, Try a sample book.\n3. Choose Try a sample book and play it.',
   'The three choices are read with their names and work. The sample book opens and plays.')
tc('ST-03', 'Start reading', W, 'Any', 'Low', False, 'AbleRead open.',
   '1. Settings, General: turn off the text on toolbar buttons, then on.\n2. Each time, move through the toolbar with the screen reader.',
   "The toolbar shows icons only, then icons with text. The screen reader reads each button's name either way, once.")
tc('OL-01', 'Online libraries', W, 'Any', 'High', True, 'Signed in to Sugamya Pustakalaya.',
   '1. Online libraries (Ctrl+L), Sugamya Pustakalaya.\n2. With the search box empty, press Tab. Type a word and press Tab again, then press Search.\n3. In the list of results, use Up and Down Arrow, Page Up and Page Down, Home and End, then Enter on a book.\n4. Use More results.',
   'With the box empty, Search is unavailable. After you type, Tab goes to the Search button, and it searches (Enter in the box does too). The results are one Tab stop: the arrow keys move through the books, Page Up and Page Down by 10, and Enter opens the book. More results adds the next page.')
tc('OL-02', 'Online libraries', W, 'Any', 'Medium', False, 'AbleRead open.',
   '1. Online libraries, Project Gutenberg.\n2. Search, and browse a category or grade list with the arrow keys.\n3. In Sugamya Pustakalaya, browse categories and Popular books the same way.',
   'Each list is one Tab stop and works with the arrow keys and Enter, in both libraries.')
tc('SE-01', 'Settings tabs', W, 'Any', 'High', True, 'AbleRead open.',
   "1. Open Settings.\n2. On the tabs, use Left and Right Arrow.\n3. Tab into a tab's settings, then press Ctrl+Tab and Ctrl+Shift+Tab.\n4. Change a setting on each of the five tabs, close Settings and open it again.",
   'General is the first tab. The screen reader says each tab and its number (for example "Display, tab, 3 of 5"). Ctrl+Tab and Ctrl+Shift+Tab move to the next and previous tab from anywhere. Changes are kept.')
tc('AM-01', 'Android menus', A, 'Any', 'High', False, 'A book open. TalkBack on.',
   '1. Find the Add bookmark button at the top of the reader and use it.\n2. Open More reading options.\n3. Swipe by heading: Bookmarks and notes, Go to, Reading aloud, This book, App.\n4. Try each command you used before.',
   'Add bookmark has its own button. More reading options has the five groups with headings, and every command is still there and works.')
tc('AM-02', 'Android menus', A, 'Any', 'Medium', False, 'TalkBack on.',
   '1. Open Settings.\n2. Swipe through: Text size and colours first, then More display options.\n3. Open More display options: Text, Colours, Spacing and layout, While reading aloud, Page numbers.',
   'Each group has a heading and a line saying what it holds. Every display setting from before is still there.')
tc('AM-03', 'Android menus', A, 'Any', 'High', True, 'A book open. TalkBack on.',
   "1. In a book, swipe through the player at the bottom: Place in the book, Previous heading, Previous phrase, Play, Next phrase, Next heading, Phone's voice, the speed.\n2. Use each one.",
   "Each has a clear name and does what it says. Phone's voice is a checkbox, dimmed unless the book has text and audio. TalkBack never stops on an empty item that reads nothing.")

# New in 0.15.0: swipe gestures
tc('GS-01', 'Swipe gestures', A, 'Text', 'High', False, 'TalkBack off. A book with text open.',
   '1. Swipe left on the book text with one finger.\n2. Swipe right.\n3. Swipe left several times quickly.',
   'Swipe left moves to the next phrase, swipe right back one. The screen does not scroll sideways, and nothing else happens.')
tc('GS-02', 'Swipe gestures', BOTH, 'Text', 'High', False, 'Touch screen (or touchpad on Windows). A book with headings and page numbers.',
   '1. Settings (Windows: Navigation tab; Android: Touch gestures): set "Swipe ... moves by" to Page, then swipe.\n2. Set it to Heading, then swipe.\n3. Set it back to Phrase.',
   'Each swipe moves one page, then one heading, as chosen. The setting is kept after closing the app.')
tc('GS-03', 'Swipe gestures', A, 'Any', 'High', False, 'TalkBack off. A book open.',
   '1. Swipe left and right with two fingers.\n2. Tap once with two fingers.\n3. Tap with two fingers again.',
   'Two-finger swipes move to the next and previous heading. A two-finger tap starts reading aloud; the next one pauses it.')
tc('GS-04', 'Swipe gestures', A, 'Screen reader', 'High', False, 'TalkBack on. A book open.',
   '1. Swipe on the book text: TalkBack moves as usual (AbleRead\'s swipes are off while TalkBack runs).\n2. Move to the Play button and open its actions (swipe up then right, or the TalkBack menu, Actions).\n3. Try each action: Next and Previous phrase, Next and Previous heading, Next and Previous page, Skip forward and back, Where am I.',
   'TalkBack\'s own swipes are not affected. The Play button lists the actions, and each one does what it says and is announced.')
tc('GS-05', 'Swipe gestures', BOTH, 'Text', 'Medium', False, 'An Urdu or Arabic book (right to left). Gestures on.',
   'Swipe right, then left.',
   'In a right-to-left book the directions are reversed: swipe right moves on, swipe left goes back.')
tc('GS-06', 'Swipe gestures', W, 'Text', 'High', False, 'A Windows PC with a touch screen. Narrator off. A book open.',
   '1. Swipe left and right on the book text with one finger.\n2. Swipe with two fingers.\n3. Tap with two fingers, twice.\n4. With NVDA or JAWS running, try again and note what happens.',
   'As on Android: one finger moves by phrase (or the chosen unit), two fingers by heading, two-finger tap plays and pauses. Write down what happens with NVDA or JAWS running, as their touch modes may take over the gestures.')
tc('GS-07', 'Swipe gestures', W, 'Text', 'High', False, 'A laptop with a precision touchpad. Narrator off. A book open.',
   '1. With two fingers on the touchpad, swipe left, then right, as if scrolling sideways.\n2. Make one long sideways swipe.',
   'Each swipe moves one step (next or previous phrase, or the chosen unit). A long swipe still moves only one step, not several.')
tc('GS-08', 'Swipe gestures', BOTH, 'Text', 'Medium', False, 'Gestures on.',
   '1. Settings: turn off swipe gestures (Windows: Navigation, Touch gestures; Android: Touch gestures).\n2. Swipe on the book text.\n3. Turn them back on.',
   'With gestures off, swiping does nothing in AbleRead (the page may scroll normally). With them on, swipes work again.')
tc('GS-09', 'Swipe gestures', W, 'Screen reader', 'Medium', False, 'Touch screen or touchpad. A book open.',
   '1. Start Narrator (Ctrl+Windows+Enter).\n2. Swipe on the book text.\n3. Stop Narrator and swipe again.',
   'While Narrator runs, its own gestures work and AbleRead\'s swipes are off. Once Narrator stops, AbleRead\'s swipes work again.')
tc('GS-10', 'Swipe gestures', BOTH, 'Text', 'Medium', False, 'A book with a wide table (Structures sample). Gestures on.',
   '1. Swipe sideways inside the wide table.\n2. Select some text (long press on Android), and drag the selection handles sideways.',
   'Inside the table, swiping scrolls the table instead of moving in the book. Selecting text works normally and doesn\'t move the reading place.')

# New in 0.15.0: App language and the text of every screen
tc('TX-01', 'App language and text', BOTH, 'Any', 'High', False, 'AbleRead open.',
   '1. Settings (Windows: General tab; Android: Language): find App language.\n2. Open the list.\n3. Choose English, close the app and open it again.\n4. Set it back to "Same as Windows" (Android: "Same as the phone").',
   'App language lists "Same as Windows" (or "Same as the phone") and English. Choosing either keeps everything in English, and the choice is kept. (Other languages appear once they are translated.)')
tc('TX-02', 'App language and text', W, 'Any', 'High', True, 'AbleRead open. A screen reader on.',
   '1. Go through every menu (Alt), every Settings tab, My books, Online libraries, Help and the user guide.\n2. Listen to every name, button, field and message.',
   'Everything reads as before, in plain English: no empty buttons, no missing labels, no words in braces such as {title} or {count}, and no strange symbols. Menu access keys (the underlined letters) still work. Write down anything odd with where you found it.')
tc('TX-03', 'App language and text', A, 'Any', 'High', True, 'TalkBack on.',
   '1. Swipe through every screen: My books, the reader and its buttons, More reading options, Libraries, Settings, Help, Highlights and notes, Bookmarks.\n2. Listen to every name, button and message.',
   'Everything reads as before: no empty items, no missing labels, no words in braces such as {name}, and no strange symbols. Write down anything odd with where you found it.')
tc('TX-04', 'App language and text', BOTH, 'Any', 'High', False, 'A book open.',
   '1. Add three bookmarks, then delete one.\n2. Add two highlights, then delete one.\n3. Ask Where am I? (Windows: Ctrl+I) in different places.\n4. Search an online library and listen to how many books were found.',
   'Messages with numbers and names read correctly, for example "Deleted (the bookmark\'s name). 2 left." and "1 book" or "3 books" (not "1 books"). The book title, page or name is filled in, never shown as {name} or {count}.')
tc('TX-05', 'App language and text', W, 'Any', 'Medium', False, 'AbleRead open.',
   '1. Try to open a file that is not a book (for example a .txt renamed to .epub).\n2. Search Sugamya Pustakalaya with the internet off.\n3. Sign in to Sugamya Pustakalaya with a wrong password.',
   'Each error message is a full, clear sentence in English, with no braces or code words.')

tc('KB-01', 'Keyboard, help and log', W, 'Any', 'Medium', False, 'AbleRead open.',
   'Press Tab and Shift+Tab repeatedly, all the way round the window.',
   "Focus goes round the window's controls: the toolbar, the contents and the reading buttons are one stop each, with the arrow keys inside them. It never lands in the app's menu by itself.")
tc('KB-02', 'Keyboard, help and log', W, 'Any', 'Medium', False, 'AbleRead open.',
   'Press Alt (or F10) and explore every menu: File, Reading, Playback, Navigate, View, Help.',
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
headers = ['ID', 'Area', 'Platform', 'Kind of book or mode', 'Priority', 'New in 0.16.0', 'Preconditions', 'Steps', 'Expected result',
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
sm.cell(r + 1, 1, 'New in 0.16.0, Fail or Partly works').font = B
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
    formula = values if isinstance(values, str) else '"' + ','.join(values) + '"'
    v = DataValidation(type='list', formula1=formula, allow_blank=True, promptTitle=title, prompt=prompt,
                       errorTitle=title, error='Please choose one of the values in the list (Alt+Down Arrow opens it).')
    v.showInputMessage = True
    v.showErrorMessage = True
    sheet.add_data_validation(v)
    v.add(rng)


listval(nb, ['Windows', 'Windows on ARM', 'Android'], f'C2:C{nb_last}', 'Platform', 'Windows, Windows on ARM or Android. Alt+Down Arrow opens the list.')
listval(nb, ['Text', 'Audio', 'Text and audio', 'Screen reader mode', 'Any'], f'D2:D{nb_last}', 'Mode', 'The reading mode. Alt+Down Arrow opens the list.')
# The areas are longer than the 255 characters Excel allows in a typed list, so they sit on a hidden sheet.
li = wb.create_sheet('Lists')
for i, area in enumerate(areas + ['Other'], 1):
    li.cell(i, 1, area)
li.sheet_state = 'hidden'
listval(nb, f"=Lists!$A$1:$A${len(areas) + 1}", f'E2:E{nb_last}', 'Area', 'The part of the app. Alt+Down Arrow opens the list.')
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
for sheet in (ws, td, tw, nb, sm, li):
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
wb._sheets = [wb['Test plan'], wb['Tester details'], wb['Test cases'], wb['New bugs'], wb['Summary'], wb['Lists']]
wb.active = 0
wb.save(OUT)
print(len(cases), 'test cases,', len(areas), 'areas')
