import 'package:flutter/services.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import 'about_screen.dart';
import 'app_log.dart';
import 'app_version.dart';
import 'i18n.dart';
import 'scrolling_page.dart';

/// "Reading commands": what every button and menu item in the app does.
class HelpScreen extends StatelessWidget {
  const HelpScreen({super.key});

  static const privacyPolicyUrl =
      'https://github.com/anubhav9001/ableread/blob/main/docs/privacy-policy.md';

  /// A getter, so it is built in the reader's language each time.
  static List<(String, List<(String, String)>)> get _sections => [
    (
      t('Reading modes'),
      [
        (t('Choosing a mode'), t('The button under Play says the mode in use. Tap it for the others, with what each one does.')),
        (t('Text only'), t('Shows the book text. Play reads it aloud with the phone\'s voice.')),
        (t('Audio only'), t('Plays the book\'s recorded narration, or the phone\'s voice if it has none. The text is hidden.')),
        (t('Text and audio'), t('Plays the narration and highlights each phrase in the text as it is read.')),
        (t('Screen reader mode'), t('Shows the whole book as one page of plain text, without pictures or styling, but with its headings, lists, tables and links. Read straight through with TalkBack or VoiceOver, or use their reading controls to move by heading, link or table. An outline marks where you are, and the app opens the book there next time. Play reads aloud from your place.')),
        (t('Unavailable modes'), t('A mode the book cannot support is dimmed, for example Text only for a book with audio only.')),
      ],
    ),
    (
      t('Buttons at the bottom of the reader'),
      [
        (t('Place in the book'), t('A slider for the whole book. Drag it, or with TalkBack swipe up or down on it: by page in a book with recorded pages, by 5 percent in other books.')),
        (t('Reading speed'), t('The button beside the reading mode. The same as in Settings.')),
        (t('Play or Pause'), t('Starts or stops reading from the current phrase.')),
        (t('Previous phrase and Next phrase'), t('Move back or forward one phrase or paragraph.')),
        (t('With the screen off'), t("Reading goes on when the screen is off or you are in another app. Play, Pause, and Skip back and forward (or Previous and Next phrase with the phone's voice) are on the lock screen and in the notification, and on headphone and Bluetooth buttons. Reading pauses for phone calls and when headphones are unplugged.")),
        (t('Previous heading and Next heading'), t('Jump to the previous or next chapter or section heading.')),
      ],
    ),
    (
      t('Top of the reader'),
      [
        (t('Contents'), t('Lists the book\'s chapters and sections. Choose one to go there.')),
        (t('Add bookmark'), t('The bookmark button at the top bookmarks your place; keep the suggested name (the start of the paragraph) or type your own. It is also in More reading options.')),
        (t('More reading options'), t('The button at the top right. Opens a list of the other commands in groups, each with a heading: Bookmarks and notes, Go to, Reading aloud, This book, and App.')),
        (t('Go back'), t('Appears at the top after you follow a link or footnote, or jump with the contents, Go to page or a bookmark. Takes you back to where you were. Go back and Go forward are also in the More reading options menu.')),
        (t('Display'), t("In Settings: Text size and Text and background colours are at the top, and More display options has the rest. How the book's text looks: typeface, text size, bold, line, word and letter spacing, line length and margins, justified text, text and background colours (or your own), hiding printed page numbers, and what is highlighted while reading aloud (the phrase, sentence or word, or nothing) and in which colour.")),
        (t('eBraille books'), t("Open as print text, translated back from braille, so they can be read aloud like any book. More reading options, Show braille, shows the braille itself (for a braille display); Show print text goes back. Remembered for all eBraille books.")),
        (t('Enlarge a picture'), t('Tap a picture in the book. It opens on its own screen with its description; pinch to zoom, or use Larger and Smaller at the top.')),
        (t('Where am I?'), t('In the More reading options menu. A screen with your place (heading, section, page, how far through the book, time left), the reading mode and speed, your bookmarks, and how long you have read this book.')),
        (t('Book information'), t('In the More reading options menu. Everything the book says about itself: title, author, narrator, publisher, subject, description, format, accessibility, and every other metadata entry.')),
        (t('Bookmarks'), t('In the More reading options menu. Lists this book\'s bookmarks in book order. Tap one to go there; its options menu has Rename and Delete.')),
        (t('Add highlight or note'), t('In the More reading options menu. Highlights the text you selected on the page in a colour, with a note if you want one. With nothing selected, highlights the paragraph you are at (or the phrase being read).')),
        (t('Highlights and notes'), t('In the same menu. Lists this book\'s highlights in book order, with their notes. Tap one to go there; its options menu changes its colour or note, or deletes it. Show highlights in the text hides or shows their colours, and Export saves them all as a web page or text file, for revision notes or an essay plan.')),
        (t('Answer boxes'), t('Books with exercises have boxes to answer in, tick boxes and choices. Tap one (with TalkBack, double tap) and type or choose, as in any form. Your answers are kept with the book on this phone and come back when you open it again.')),
        (t('Go to page'), t('In the More reading options menu. Type a printed page number to go to that page.')),
        (t('Next page and Previous page'), t('In the same menu. Move by printed page.')),
        (t('Next section and Previous section'), t('In the same menu. Move to the next or previous section of the contents at the same level, skipping its sub-sections (for example, chapter to chapter).')),
        (t('Skip back and Skip forward'), t('In the same menu, for books with recorded narration. Move back or forward by the seconds chosen in Settings (10 to start with).')),
        (t('Go to time or percentage'), t('In the same menu. Type 50 for halfway through the book, or a time such as 1:30:00 in a book with recorded narration.')),
        (t('Step out of table, list or note'), t('In the same menu. Goes to what follows the table, list or note you are in.')),
        (t('Read selected text'), t('In the same menu. Reads only the text you have selected on the page.')),
        (t('Sleep timer'), t('In the same menu. Stops reading after 5 minutes to 2 hours. Where am I? shows the time left.')),
        (t('Close book'), t('In the same menu. Goes back to My books; your place is kept.')),
        (t('Settings'), t('In the More reading options menu, or on the My books screen. In groups with headings: text size and colours, reading speed, the voice for reading aloud (Automatic reads each passage in its own language), how far Skip back and forward move, what is read aloud (page numbers, notes, sidebars, picture descriptions), heading depth (which headings Previous and Next heading stop at, such as chapters only), how many levels the contents list shows, and screen reader mode. Remembered for all books.')),
      ],
    ),
    (
      t('Getting books'),
      [
        (t('Add book'), t('On My books. Opens an EPUB or zipped DAISY book stored on this phone. With no books yet, My books shows Add a book from this phone, Find a book in an online library, and Try a sample book (a short book with text and recorded audio).')),
        (t('Online libraries'), t('On My books. Choose Sugamya Pustakalaya to search and browse its books, or Project Gutenberg to search, browse and choose Download and open.')),
        (t('Search, sort and filter'), t('At the top of My books. Search by title or author; Sort and filter by last read, title, author or date added, and by format, source, finished and your tags. Show as grid with covers, or as a list. Remembered for next time.')),
        (t('Book details, tags and finished'), t('In a book\'s More options menu on My books: Book details (including what the book says about its accessibility), Tags (your own shelves, such as Class 12), and Mark as finished. A book is marked finished when reading reaches its end.')),
        (t('Remove from phone'), t('In a book\'s options menu on My books.')),
      ],
    ),
    (
      t('Touch gestures'),
      [
        (t('Swipe left or right'), t('On the book text, moves to the next or previous phrase (or page, or heading: choose in Settings, Touch gestures). In a right-to-left book, swipe right to move on.')),
        (t('Swipe left or right with two fingers'), t('Moves to the next or previous heading.')),
        (t('Tap with two fingers'), t('Plays or pauses.')),
        (t('With TalkBack'), t('TalkBack uses swipes itself, so these gestures are off while it runs. Instead, put TalkBack on the Play button and open its actions (swipe up then right, or use the TalkBack menu): Next and Previous phrase, heading and page, Skip forward and back, and Where am I.')),
      ],
    ),
    (
      t('Good to know'),
      [
        (t('Your place'), t('The app remembers where you stopped in each book, down to the paragraph, also when TalkBack or VoiceOver was reading, and takes you back there when you open the book again.')),
        (t('Screen readers'), t('With TalkBack or VoiceOver, swipe through the book text as on any page. Stepping by phrase moves the screen reader to the new phrase.')),
      ],
    ),
  ];

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(t('Reading commands'))),
      body: ScrollingPage(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
        children: [
          for (final (title, items) in _sections) ...[
            Padding(
              padding: const EdgeInsets.only(top: 20, bottom: 4),
              child: Semantics(header: true, child: Text(title, style: theme.textTheme.titleLarge)),
            ),
            for (final (name, description) in items)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                // Read as one item: the command name, then what it does.
                child: MergeSemantics(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(name, style: theme.textTheme.titleMedium),
                      Text(description),
                    ],
                  ),
                ),
              ),
          ],
          const Padding(padding: EdgeInsets.only(top: 24), child: AppVersionText()),
          Padding(
            padding: const EdgeInsets.only(top: 16),
            child: OutlinedButton.icon(
              icon: const Icon(Icons.info_outline),
              label: Text(t('About AbleRead')),
              onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const AboutScreen())),
            ),
          ),
          // Google Play requires a link to the privacy policy inside the app.
          Padding(
            padding: const EdgeInsets.only(top: 16),
            child: OutlinedButton.icon(
              icon: const Icon(Icons.privacy_tip_outlined),
              label: Text(t('Privacy policy')),
              onPressed: () => launchUrl(Uri.parse(privacyPolicyUrl), mode: LaunchMode.externalApplication),
            ),
          ),
          // Tester builds keep a log; copying it lets a tester paste it into a report.
          if (AppLog.enabled)
            Padding(
              padding: const EdgeInsets.only(top: 16),
              child: OutlinedButton.icon(
                icon: const Icon(Icons.copy),
                label: Text(t('Copy the app log, for a problem report')),
                onPressed: () async {
                  await Clipboard.setData(ClipboardData(text: AppLog.read()));
                  if (context.mounted) {
                    ScaffoldMessenger.of(context)
                        .showSnackBar(SnackBar(content: Text(t('App log copied. Paste it into your email or report.'))));
                  }
                },
              ),
            ),
        ],
      ),
    );
  }
}
