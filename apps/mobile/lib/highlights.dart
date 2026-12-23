import 'dart:convert';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'announcer.dart';
import 'field_label.dart';
import 'app_log.dart';
import 'bookmarks.dart' show compareOrder;
import 'i18n.dart';
import 'text_direction.dart';

/// The highlight colours, in the order they are offered, with their names as read out and the
/// background they have in the text (web-view, display.ts). A getter, so the names are in the
/// reader's language.
List<(String id, String name, Color colour)> get highlightColours => [
      ('yellow', t('Yellow'), const Color(0xFFFFF176)),
      ('green', t('Green'), const Color(0xFFA5E8B0)),
      ('blue', t('Blue'), const Color(0xFFA8DCFA)),
      ('pink', t('Pink'), const Color(0xFFF8BBD0)),
      ('orange', t('Orange'), const Color(0xFFFFCC80)),
    ];

String colourName(String id) => highlightColours.firstWhere((c) => c.$1 == id, orElse: () => highlightColours.first).$2;
Color colourOf(String id) => highlightColours.firstWhere((c) => c.$1 == id, orElse: () => highlightColours.first).$3;

/// A passage the reader highlighted, with their note if they wrote one. Kept as the page gives
/// it (web-view, highlights.ts), so the same highlight can be found and coloured again.
class Highlight {
  Highlight({
    required this.id,
    required this.colour,
    required this.note,
    required this.where,
    required this.order,
    required this.created,
    required this.clipIndex,
    this.anchor,
    this.times,
  });

  factory Highlight.fromJson(Map<String, dynamic> json) => Highlight(
        id: json['id'] as String,
        colour: (json['colour'] as String?) ?? 'yellow',
        note: (json['note'] as String?) ?? '',
        where: (json['where'] as String?) ?? '',
        order: [for (final n in (json['order'] as List? ?? const [])) (n as num).toInt()],
        created: (json['created'] as int?) ?? 0,
        clipIndex: (json['clipIndex'] as int?) ?? 0,
        anchor: (json['anchor'] as Map?)?.cast<String, dynamic>(),
        times: json['times'] as String?,
      );

  final String id;
  String colour;
  String note;

  /// Where it is, as said in the list: "Chapter 3, Page 41".
  final String where;

  /// Its position in the book, for listing in book order.
  final List<int> order;
  final int created;

  /// The narration clip it starts at.
  final int clipIndex;

  /// The highlighted words and where they are: docPath, block, offset, text.
  final Map<String, dynamic>? anchor;

  /// For narration without text: the time the passage starts and ends.
  final String? times;

  String get text => (anchor?['text'] as String?) ?? '';
  String? get docPath => anchor?['docPath'] as String?;
  int? get block => (anchor?['block'] as num?)?.toInt();

  /// The words, cut to about [max] characters.
  String snippet([int max = 80]) {
    final words = text;
    if (words.isEmpty) return times == null ? t('Narration') : t('Narration, {times}', {'times': times});
    if (words.length <= max) return words;
    final cut = words.lastIndexOf(' ', max);
    return '${words.substring(0, cut > max ~/ 2 ? cut : max)}…';
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'colour': colour,
        'note': note,
        'where': where,
        'order': order,
        'created': created,
        'clipIndex': clipIndex,
        if (anchor != null) 'anchor': anchor,
        if (times != null) 'times': times,
      };
}

/// Parts joined as sentences, without a second full stop after one that ends in its own.
String sentences(List<String?> parts) {
  final kept = [for (final p in parts) if (p != null && p.isNotEmpty) p];
  return [
    for (var i = 0; i < kept.length; i++)
      i < kept.length - 1 && !RegExp(r'[.!?…:]$').hasMatch(kept[i]) ? '${kept[i]}.' : kept[i],
  ].join(' ');
}

/// "Yellow: the words. Note: …", as said in the list.
String describeHighlight(Highlight h, [int max = 80]) =>
    sentences([
      t('{colour}: {words}', {'colour': colourName(h.colour), 'words': h.snippet(max)}),
      if (h.note.isNotEmpty) t('Note: {note}', {'note': h.note}),
    ]);

/// One book's highlights, kept on the phone; and whether highlights are shown in the text.
class HighlightStore {
  HighlightStore(this.bookId);

  final String bookId;

  String get _key => 'highlights:$bookId';
  static const _shownKey = 'showHighlights';
  static const _colourKey = 'highlightColour';

  Future<List<Highlight>> load() async {
    final raw = (await SharedPreferences.getInstance()).getString(_key);
    if (raw == null) return [];
    try {
      return [for (final h in jsonDecode(raw) as List) Highlight.fromJson((h as Map).cast<String, dynamic>())];
    } catch (_) {
      return [];
    }
  }

  Future<void> save(List<Highlight> list) async {
    list.sort((a, b) {
      final d = compareOrder(a.order, b.order);
      return d != 0 ? d : a.created - b.created;
    });
    final prefs = await SharedPreferences.getInstance();
    if (list.isEmpty) {
      await prefs.remove(_key);
    } else {
      await prefs.setString(_key, jsonEncode([for (final h in list) h.toJson()]));
    }
  }

  static Future<bool> shown() async => (await SharedPreferences.getInstance()).getBool(_shownKey) ?? true;
  static Future<void> setShown(bool on) async => (await SharedPreferences.getInstance()).setBool(_shownKey, on);
  static Future<String> lastColour() async => (await SharedPreferences.getInstance()).getString(_colourKey) ?? 'yellow';
  static Future<void> setLastColour(String id) async => (await SharedPreferences.getInstance()).setString(_colourKey, id);
}

/// Asks for a highlight's colour and note. Null when cancelled.
Future<({String colour, String note})?> askHighlight(BuildContext context,
    {required String title, required String action, required String words, required String colour, String note = ''}) {
  final controller = TextEditingController(text: note);
  var chosen = colour;
  return showDialog<({String colour, String note})>(
    context: context,
    builder: (context) => StatefulBuilder(
      builder: (context, setState) => AlertDialog(
        title: Text(title),
        scrollable: true,
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            BookText(words),
            const SizedBox(height: 12),
            Semantics(header: true, child: Text(t('Colour'), style: Theme.of(context).textTheme.titleSmall)),
            RadioGroup<String>(
              groupValue: chosen,
              onChanged: (v) => setState(() => chosen = v ?? chosen),
              child: Column(
                children: [
                  for (final (id, name, swatch) in highlightColours)
                    RadioListTile<String>(
                      value: id,
                      contentPadding: EdgeInsets.zero,
                      title: Text(name),
                      secondary: ExcludeSemantics(
                        child: Container(
                          width: 28,
                          height: 28,
                          decoration: BoxDecoration(color: swatch, border: Border.all(color: Colors.black54), borderRadius: BorderRadius.circular(4)),
                        ),
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: controller,
              minLines: 2,
              maxLines: 6,
              textCapitalization: TextCapitalization.sentences,
              decoration: InputDecoration(label: FieldLabel(t('Note (optional)'), controller: controller), border: const OutlineInputBorder()),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: Text(t('Cancel'))),
          TextButton(
              onPressed: () => Navigator.pop(context, (colour: chosen, note: controller.text.trim())), child: Text(action)),
        ],
      ),
    ),
  );
}

/// Makes the exported document: format 'html' (a web page) or 'text'.
typedef HighlightExporter = Future<String> Function(List<Highlight> list, String format);

/// The book's highlights and notes in book order: tap one to go there (it is returned). Each can
/// have its colour or note changed, or be deleted; all can be exported, or hidden in the text.
class HighlightsScreen extends StatefulWidget {
  const HighlightsScreen({super.key, required this.store, required this.bookTitle, required this.export, this.onChanged});

  final HighlightStore store;
  final String bookTitle;
  final HighlightExporter export;

  /// Highlights were changed, deleted, shown or hidden: the reader colours them afresh.
  final VoidCallback? onChanged;

  @override
  State<HighlightsScreen> createState() => _HighlightsScreenState();
}

class _HighlightsScreenState extends State<HighlightsScreen> {
  List<Highlight>? _list;
  bool _shown = true;
  String _filter = '';
  final _announcer = Announcer();

  @override
  void initState() {
    super.initState();
    () async {
      final list = await widget.store.load();
      final shown = await HighlightStore.shown();
      if (mounted) setState(() => (_list = list, _shown = shown));
    }();
  }

  @override
  void dispose() {
    _announcer.dispose();
    super.dispose();
  }

  List<Highlight> get _visible => [for (final h in _list ?? const <Highlight>[]) if (_filter.isEmpty || h.colour == _filter) h];

  Future<void> _edit(Highlight h) async {
    final result = await askHighlight(context,
        title: t('Change highlight'), action: t('Save'), words: h.snippet(160), colour: h.colour, note: h.note);
    if (result == null || !mounted) return;
    setState(() {
      h.colour = result.colour;
      h.note = result.note;
    });
    await widget.store.save(_list!);
    widget.onChanged?.call();
    if (mounted) {
      _announcer.say(
          context,
          h.note.isEmpty
              ? t('Saved: {colour}', {'colour': colourName(h.colour)})
              : t('Saved: {colour}, with a note', {'colour': colourName(h.colour)}));
    }
  }

  Future<void> _delete(Highlight h) async {
    setState(() => _list!.remove(h));
    await widget.store.save(_list!);
    widget.onChanged?.call();
    if (!mounted) return;
    final left = _visible.length;
    final colour = colourName(h.colour).toLowerCase();
    _announcer.say(
        context,
        left == 0
            ? t('Deleted {colour} highlight. None left.', {'colour': colour})
            : tp('Deleted {colour} highlight. {count} left.', 'Deleted {colour} highlight. {count} left.', left, {'colour': colour}));
  }

  Future<void> _setShown(bool on) async {
    setState(() => _shown = on);
    await HighlightStore.setShown(on);
    widget.onChanged?.call();
    if (mounted) _announcer.say(context, on ? t('Highlights shown in the text') : t('Highlights hidden in the text. They are still kept here.'));
  }

  Future<void> _export() async {
    final list = _visible.isNotEmpty ? _visible : (_list ?? const <Highlight>[]);
    if (list.isEmpty) return;
    final format = await showDialog<String>(
      context: context,
      builder: (context) => SimpleDialog(
        title: Text(t('Export highlights and notes as')),
        children: [
          SimpleDialogOption(onPressed: () => Navigator.pop(context, 'html'), child: Text(t('Web page (opens in a browser or Word)'))),
          SimpleDialogOption(onPressed: () => Navigator.pop(context, 'text'), child: Text(t('Text file'))),
        ],
      ),
    );
    if (format == null || !mounted) return;
    try {
      final content = await widget.export(list, format);
      final name = t('{title} - highlights', {
        'title': widget.bookTitle.replaceAll(RegExp(r'[\\/:*?"<>|]+'), ' ').replaceAll(RegExp(r'\s+'), ' ').trim()
      });
      final uri = await FilePicker.saveFile(
        fileName: '${name.length > 90 ? name.substring(0, 90) : name}.${format == 'html' ? 'html' : 'txt'}',
        // A byte order mark, so other apps read Hindi and other scripts correctly.
        bytes: utf8.encode('﻿$content'),
        mimeType: format == 'html' ? 'text/html' : 'text/plain',
        dialogTitle: t('Export highlights and notes'),
      );
      if (uri == null || !mounted) return;
      AppLog.info('highlights', 'Exported ${list.length} highlights');
      _announcer.say(context, tp('Saved {count} highlight.', 'Saved {count} highlights.', list.length));
    } catch (e) {
      AppLog.write('error', 'highlights', 'Export failed: $e');
      if (mounted) _announcer.say(context, t('The highlights could not be saved.'));
    }
  }

  @override
  Widget build(BuildContext context) {
    final all = _list;
    final list = _visible;
    return Scaffold(
      appBar: AppBar(
        title: Text(t('Highlights and notes')),
        actions: [
          if (all != null && all.isNotEmpty)
            IconButton(icon: const Icon(Icons.save_alt), tooltip: t('Export highlights and notes'), onPressed: _export),
        ],
      ),
      body: Column(
        children: [
          AnnouncementRegion(announcer: _announcer),
          SwitchListTile(title: Text(t('Show highlights in the text')), value: _shown, onChanged: _setShown),
          if (all != null && all.isNotEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: DropdownButtonFormField<String>(
                initialValue: _filter,
                isExpanded: true,
                decoration: InputDecoration(labelText: t('Show')),
                items: [
                  DropdownMenuItem(value: '', child: Text(t('All colours'))),
                  for (final (id, name, _) in highlightColours) DropdownMenuItem(value: id, child: Text(name)),
                ],
                onChanged: (v) => setState(() => _filter = v ?? ''),
              ),
            ),
          Expanded(
            child: all == null
                ? Center(child: CircularProgressIndicator(semanticsLabel: t('Loading highlights')))
                : list.isEmpty
                    ? Center(
                        child: Padding(
                          padding: const EdgeInsets.all(24),
                          child: Text(
                              all.isEmpty
                                  ? t('No highlights in this book yet. While reading, select some text (or go to a paragraph) '
                                      'and choose Add highlight or note in the More reading options menu.')
                                  : t('No {colour} highlights. Choose All colours to see the others.',
                                      {'colour': colourName(_filter).toLowerCase()}),
                              textAlign: TextAlign.center),
                        ),
                      )
                    : ListView.builder(
                        itemCount: list.length,
                        itemBuilder: (context, i) {
                          final h = list[i];
                          return ListTile(
                            leading: ExcludeSemantics(
                              child: Container(
                                width: 16,
                                height: 40,
                                decoration: BoxDecoration(color: colourOf(h.colour), border: Border.all(color: Colors.black54)),
                              ),
                            ),
                            title: BookText(describeHighlight(h)),
                            subtitle: h.where.isEmpty ? null : Text(h.where),
                            onTap: () => Navigator.pop(context, h),
                            trailing: PopupMenuButton<String>(
                              tooltip: t('Options for {colour} highlight: {words}', {'colour': colourName(h.colour).toLowerCase(), 'words': h.snippet(40)}),
                              onSelected: (choice) => choice == 'edit' ? _edit(h) : _delete(h),
                              itemBuilder: (_) => [
                                PopupMenuItem(value: 'edit', child: Text(t('Change colour or note'))),
                                PopupMenuItem(value: 'delete', child: Text(t('Delete'))),
                              ],
                            ),
                          );
                        },
                      ),
          ),
        ],
      ),
    );
  }
}
