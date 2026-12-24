import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:url_launcher/url_launcher.dart';

import 'announcer.dart';
import 'field_label.dart';
import 'app_theme.dart';
import 'app_log.dart';
import 'download_progress.dart';
import 'book_store.dart';
import 'my_books.dart';
import 'i18n.dart';
import 'opds.dart';
import 'result_card.dart';
import 'sugamya.dart';
import 'sugamya_account.dart';
import 'sugamya_credit.dart';

/// What the Sugamya screens share: the catalogue, the reader's account, and where downloaded
/// books go.
class SugamyaServices {
  const SugamyaServices({required this.client, required this.account, required this.store, required this.onBook});

  final SugamyaClient client;
  final SugamyaAccount account;
  final BookStore store;
  final Future<void> Function(StoredBook book) onBook;

  /// Whether a book of this title was downloaded from the library before.
  bool inMyBooks(String title) {
    String norm(String s) => s.replaceAll(RegExp(r'\s+'), ' ').trim().toLowerCase();
    return store.books.any((b) => b.source == 'sugamya' && norm(b.title) == norm(title));
  }
}

String _message(Object e) => e is CatalogException ? e.message : '$e';

/// On a book's details: "Ask for this book", or what stands in its way.
class SugamyaRequestPart extends StatefulWidget {
  const SugamyaRequestPart({super.key, required this.services, required this.id, required this.title, required this.format});

  final SugamyaServices services;
  final String id;
  final String title;
  final String format;

  @override
  State<SugamyaRequestPart> createState() => _SugamyaRequestPartState();
}

class _SugamyaRequestPartState extends State<SugamyaRequestPart> {
  SugamyaAccountInfo? _account;
  bool _loaded = false;
  bool _asking = false;
  String? _reply;
  final _replyFocus = FocusNode();

  @override
  void initState() {
    super.initState();
    _refresh();
  }

  @override
  void dispose() {
    _replyFocus.dispose();
    super.dispose();
  }

  Future<void> _refresh() async {
    final account = await widget.services.account.info();
    if (mounted) {
      setState(() {
        _account = account;
        _loaded = true;
      });
    }
  }

  Future<void> _ask() async {
    setState(() => _asking = true);
    try {
      final reply = await widget.services.account.requestBook(widget.id, widget.format, title: widget.title);
      if (!mounted) return;
      setState(() => _reply = reply);
      if (isSugamyaRequestAccepted(reply) && isSugamyaInstantFormat(widget.format)) {
        // The library makes this format in seconds: wait for the link and download, as if it were direct.
        _push(SugamyaRequestsScreen(services: widget.services, waitFor: (title: widget.title, format: widget.format)));
        return;
      }
      WidgetsBinding.instance.addPostFrameCallback((_) => _replyFocus.requestFocus());
    } catch (e) {
      if (!mounted) return;
      setState(() => _asking = false);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(t('{title}: {error}', {'title': widget.title, 'error': _message(e)}))));
    }
  }

  void _push(Widget screen) async {
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => screen));
    await _refresh();
  }

  @override
  Widget build(BuildContext context) {
    final f = widget.format;
    if (f.isEmpty || f == sugamyaNotAvailable || !sugamyaFormatReadable(f) || sugamyaFormatId(f) == null) {
      return Text(t("AbleRead can't download this copy. Search for the same title in a DAISY or EPUB format."));
    }
    if (!_loaded) return const SizedBox.shrink();
    if (_account == null) {
      return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(t('To download this book, sign in with your Sugamya Pustakalaya account.')),
        const SizedBox(height: 8),
        FilledButton(onPressed: () => _push(SugamyaSignInScreen(services: widget.services)), child: Text(t('Sign in to ask for this book'))),
      ]);
    }
    final reply = _reply;
    if (reply != null) {
      final accepted = isSugamyaRequestAccepted(reply);
      return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Focus(
          focusNode: _replyFocus,
          child: Text(accepted
              ? isSugamyaInstantFormat(widget.format)
                  ? t("{reply} When it's ready, it shows in My download requests; download it from there.", {'reply': _sentence(reply)})
                  : t("{reply} Sugamya Pustakalaya prepares the book, which can take a few hours. When it's ready, it shows "
                      'in My download requests (and the library sends you an email or SMS); download it from there.', {'reply': _sentence(reply)})
              : t('Sugamya Pustakalaya says: {reply} {refused}', {'reply': _sentence(reply), 'refused': sugamyaRequestRefused})),
        ),
        const SizedBox(height: 8),
        accepted
            ? OutlinedButton(
                onPressed: () => _push(SugamyaRequestsScreen(services: widget.services)), child: Text(t('My download requests')))
            : OutlinedButton(
                onPressed: () => launchUrl(Uri.parse(sugamyaSite), mode: LaunchMode.externalApplication),
                child: Text(t('Open the Sugamya Pustakalaya website'))),
      ]);
    }
    return FilledButton(onPressed: _asking ? null : _ask, child: Text(_asking ? t('Asking Sugamya Pustakalaya…') : t('Ask for this book')));
  }
}

/// Sign in, or (when signed in) who is signed in, with Sign out.
class SugamyaSignInScreen extends StatefulWidget {
  const SugamyaSignInScreen({super.key, required this.services});

  final SugamyaServices services;

  @override
  State<SugamyaSignInScreen> createState() => _SugamyaSignInScreenState();
}

class _SugamyaSignInScreenState extends State<SugamyaSignInScreen> {
  final _announcer = Announcer();
  final _user = TextEditingController();
  final _password = TextEditingController();
  final _passwordFocus = FocusNode();
  SugamyaAccountInfo? _account;
  bool _loaded = false;
  bool _busy = false;
  bool _showPassword = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    widget.services.account.info().then((a) {
      if (mounted) {
        setState(() {
          _account = a;
          _loaded = true;
        });
      }
    });
  }

  @override
  void dispose() {
    _announcer.dispose();
    _user.dispose();
    _password.dispose();
    _passwordFocus.dispose();
    super.dispose();
  }

  Future<void> _signIn() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final account = await widget.services.account.signIn(_user.text, _password.text);
      _password.clear();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(t('Signed in as {name}.', {'name': account.shownName}))));
      Navigator.of(context).pop();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = _message(e);
      });
      _announcer.say(context, _error!);
      _passwordFocus.requestFocus();
    }
  }

  Future<void> _signOut() async {
    await widget.services.account.signOut();
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(t('Signed out of Sugamya Pustakalaya.'))));
    Navigator.of(context).pop();
  }

  Future<void> _website(String url) async {
    if (!await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication) && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(t('Could not open the browser. The address is {url}', {'url': url}))));
    }
  }

  @override
  Widget build(BuildContext context) {
    final account = _account;
    return Scaffold(
      appBar: AppBar(title: Text(account == null ? t('Sign in to Sugamya Pustakalaya') : t('Your account'))),
      bottomNavigationBar: SugamyaBottom(children: [AnnouncementRegion(announcer: _announcer)]),
      body: !_loaded
          ? const SizedBox.shrink()
          : account != null
              ? SingleChildScrollView(padding: const EdgeInsets.all(16), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Text(t('Signed in as {name} ({user}).', {'name': account.shownName, 'user': account.user})),
                  const SizedBox(height: 8),
                  Text(t("AbleRead keeps your password in this phone's secure storage.")),
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: () => Navigator.of(context)
                        .pushReplacement(MaterialPageRoute<void>(builder: (_) => SugamyaRequestsScreen(services: widget.services))),
                    child: Text(t('My download requests')),
                  ),
                  const SizedBox(height: 8),
                  OutlinedButton(onPressed: _signOut, child: Text(t('Sign out'))),
                ]))
              : AutofillGroup(
                  child: SingleChildScrollView(padding: const EdgeInsets.all(16), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    Text(t('Sign in with the user ID or email and password of your Sugamya Pustakalaya membership.')),
                    const SizedBox(height: 16),
                    TextField(
                      controller: _user,
                      autofocus: true,
                      autofillHints: const [AutofillHints.username],
                      textInputAction: TextInputAction.next,
                      decoration: InputDecoration(label: FieldLabel(t('User ID or email'), controller: _user)),
                    ),
                    const SizedBox(height: 8),
                    TextField(
                      controller: _password,
                      focusNode: _passwordFocus,
                      obscureText: !_showPassword,
                      // Shown, it is still a password: nothing to correct or suggest.
                      autocorrect: false,
                      enableSuggestions: false,
                      autofillHints: const [AutofillHints.password],
                      textInputAction: TextInputAction.done,
                      onSubmitted: (_) => _busy ? null : _signIn(),
                      decoration: InputDecoration(
                        label: FieldLabel(t('Password'), controller: _password),
                        errorText: _error,
                        errorMaxLines: 4,
                        suffixIcon: IconButton(
                          tooltip: _showPassword ? t('Hide password') : t('Show password'),
                          icon: Icon(_showPassword ? Icons.visibility_off_outlined : Icons.visibility_outlined),
                          onPressed: () => setState(() => _showPassword = !_showPassword),
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),
                    FilledButton(onPressed: _busy ? null : _signIn, child: Text(_busy ? t('Signing in…') : t('Sign in'))),
                    const SizedBox(height: 16),
                    TextButton(
                      onPressed: () => _website(sugamyaForgotPassword),
                      child: Text(t('Forgot your password? Opens the Sugamya Pustakalaya website')),
                    ),
                    TextButton(
                      onPressed: () => _website(sugamyaJoin),
                      child: Text(t('Not a member yet? Join on the Sugamya Pustakalaya website')),
                    ),
                  ])),
                ),
    );
  }
}

/// The books the reader asked for; ready ones download into My books.
class SugamyaRequestsScreen extends StatefulWidget {
  const SugamyaRequestsScreen({super.key, required this.services, this.waitFor});

  final SugamyaServices services;

  /// A book just asked for in a format the library makes at once: wait for it and download it.
  final ({String title, String format})? waitFor;

  @override
  State<SugamyaRequestsScreen> createState() => _SugamyaRequestsScreenState();
}

class _SugamyaRequestsScreenState extends State<SugamyaRequestsScreen> {
  final _announcer = Announcer();
  List<SugamyaRequest>? _requests;
  String? _error;
  String _downloading = '';
  int _lastStep = 0;

  /// Bytes so far and the whole size (0 when unknown) of the download under way, or null.
  (int, int)? _progress;

  /// Stops the download under way.
  DownloadCancel _cancel = DownloadCancel();

  @override
  void initState() {
    super.initState();
    final waitFor = widget.waitFor;
    if (waitFor == null) {
      _load();
    } else {
      WidgetsBinding.instance.addPostFrameCallback((_) => _waitForBook(waitFor.title, waitFor.format));
    }
  }

  Future<void> _waitForBook(String title, String format) async {
    // The list stays on its loading indicator meanwhile.
    _announcer.say(context, t('Sugamya Pustakalaya is making {title}. This usually takes a few seconds.', {'title': title}));
    try {
      if (await _downloadWhenReady(title, format)) return;
      if (!mounted) return;
      await _load();
      if (!mounted) return;
      _announcer.say(context, t("{title}: Sugamya Pustakalaya hasn't finished making it yet. Choose Refresh in a minute.", {'title': title}));
    } catch (e) {
      if (!mounted) return;
      setState(() => _downloading = '');
      await _load();
    }
  }

  /// After asking for a format the library makes at once: waits for its link (seen within
  /// seconds; up to 30 s), then downloads and opens it. False when the link didn't come.
  Future<bool> _downloadWhenReady(String title, String format) async {
    final wanted = SugamyaRequest(title: title, format: format, status: '', ready: false, url: '');
    setState(() => _downloading = title);
    for (var i = 0; i < 10; i++) {
      await Future<void>.delayed(const Duration(seconds: 3));
      final fresh = (await widget.services.account.requests()).where((x) => x.ready && _same(x, wanted)).firstOrNull;
      if (!mounted) return true;
      if (fresh != null) {
        setState(() => _downloading = '');
        await _download(fresh);
        return true;
      }
    }
    if (mounted) setState(() => _downloading = '');
    return false;
  }

  @override
  void dispose() {
    _announcer.dispose();
    super.dispose();
  }

  /// After waiting for a book just asked for (see [SugamyaRequestsScreen.waitFor]) the list isn't there yet.
  void _loadIfNeeded() {
    if (_requests == null && _error == null) unawaited(_load());
  }

  Future<void> _load() async {
    setState(() {
      _error = null;
      _requests = null;
    });
    try {
      final requests = await widget.services.account.requests();
      if (!mounted) return;
      setState(() => _requests = requests);
      final ready = requests.where((r) => r.ready).length;
      _announcer.say(context,
          requests.isEmpty
              ? t('No download requests.')
              : tp('{count} request, {ready} ready to download.', '{count} requests, {ready} ready to download.', requests.length,
                  {'ready': ready}));
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = _message(e));
      _announcer.say(context, _error!);
    }
  }

  /// What choosing a download request does, by what Reader knows of it.
  Future<void> _choose(SugamyaRequest r) async {
    switch (r.state) {
      case SugamyaRequestState.ready:
        return _download(r);
      case SugamyaRequestState.renew:
        return _renew(r);
      case SugamyaRequestState.preparing:
        return _checkAgain(r);
      case SugamyaRequestState.expired:
        return _askAgain(r);
      case SugamyaRequestState.unknown:
        if (r.ready) return _download(r);
        _announcer.say(
            context,
            t('{title}: no download link yet. If you asked for it more than {days} days ago, the link has expired: '
                'find the book and choose Ask for this book again.', {'title': r.title, 'days': sugamyaLinkDays}));
    }
  }

  /// A request still being prepared: asks the library for its status now (DFI: Reader should check
  /// whenever the reader chooses a request), and downloads the book if it has become ready.
  Future<void> _checkAgain(SugamyaRequest r) async {
    _announcer.say(context, t('{title}: checking with Sugamya Pustakalaya…', {'title': r.title}));
    List<SugamyaRequest> fresh;
    try {
      fresh = await widget.services.account.requests();
    } catch (e) {
      if (!mounted) return;
      _announcer.say(context, _message(e));
      return;
    }
    if (!mounted) return;
    setState(() => _requests = fresh);
    final same = fresh.where((x) => _same(x, r)).toList();
    final now = same.where((x) => x.ready).firstOrNull ?? same.firstOrNull;
    if (now != null && now.ready) return _download(now);
    final status = now?.status.trim() ?? '';
    _announcer.say(
        context,
        status.isEmpty
            ? t('{title}: still being prepared. Books with audio can take a few hours; choose it again later to check.', {'title': r.title})
            : t('{title}: still being prepared ({status}). Books with audio can take a few hours; choose it again later to check.',
                {'title': r.title, 'status': status}));
  }

  /// The book's ID: remembered when Reader asked for it, or found by its exact title.
  Future<String?> _bookIdFor(SugamyaRequest r) async {
    if (r.bookId != null) return r.bookId;
    final found = await widget.services.client.books(SugamyaSearch(r.title), 1);
    return sugamyaBookByTitle(found.items, r.title)?.id;
  }

  bool _same(SugamyaRequest a, SugamyaRequest b) =>
      a.title.replaceAll(RegExp(r'\s+'), ' ').trim().toLowerCase() == b.title.replaceAll(RegExp(r'\s+'), ' ').trim().toLowerCase() &&
      a.format.trim().toLowerCase() == b.format.trim().toLowerCase();

  /// A format the library makes at once whose link expired: ask again, wait for the link, download.
  Future<void> _renew(SugamyaRequest r) async {
    if (_downloading.isNotEmpty) return;
    setState(() => _downloading = r.title);
    _announcer.say(context, t('{title}: the download link expired. Asking Sugamya Pustakalaya for a new one.', {'title': r.title}));
    try {
      final id = await _bookIdFor(r);
      if (!mounted) return;
      if (id == null) {
        setState(() => _downloading = '');
        _announcer.say(context,
            t("{title}: the download link expired, and AbleRead couldn't find the book to ask again. Search for it and choose Ask for this book.",
                {'title': r.title}));
        return;
      }
      final reply = await widget.services.account.requestBook(id, r.format, title: r.title);
      if (!mounted) return;
      if (!isSugamyaRequestAccepted(reply)) {
        setState(() => _downloading = '');
        _announcer.say(context, t('{title}: Sugamya Pustakalaya says: {reply}', {'title': r.title, 'reply': reply}));
        return;
      }
      setState(() => _downloading = '');
      if (await _downloadWhenReady(r.title, r.format) || !mounted) return;
      _announcer.say(context, t("{title}: AbleRead asked for a new link, but it isn't ready yet. Choose Refresh in a minute.", {'title': r.title}));
    } catch (e) {
      if (!mounted) return;
      setState(() => _downloading = '');
      _announcer.say(context, t('{title}: {error}', {'title': r.title, 'error': _message(e)}));
    }
  }

  /// A format the library prepares over hours whose link expired: ask again.
  Future<void> _askAgain(SugamyaRequest r) async {
    _announcer.say(context, t('{title}: the download link expired. Asking Sugamya Pustakalaya again.', {'title': r.title}));
    try {
      final id = await _bookIdFor(r);
      if (!mounted) return;
      if (id == null) {
        _announcer.say(context, t('{title}: the download link expired. Search for the book and choose Ask for this book again.', {'title': r.title}));
        return;
      }
      final reply = await widget.services.account.requestBook(id, r.format, title: r.title);
      if (!mounted) return;
      _announcer.say(
          context,
          isSugamyaRequestAccepted(reply)
              ? t('{title}: the download link expired, so AbleRead asked for the book again. '
                  'Sugamya Pustakalaya prepares it, which can take a few hours; choose Refresh later.', {'title': r.title})
              : t('{title}: Sugamya Pustakalaya says: {reply}', {'title': r.title, 'reply': reply}));
    } catch (e) {
      if (!mounted) return;
      _announcer.say(context, t('{title}: {error}', {'title': r.title, 'error': _message(e)}));
    }
  }

  Future<void> _download(SugamyaRequest r) async {
    if (_downloading.isNotEmpty) return;
    final asked = (title: r.title, key: r.format);
    final mine = widget.services.store.downloaded('sugamya', asked);
    final choice = mine == null ? null : await askAboutCopy(context, mine, download: true);
    if (!mounted) return;
    if (choice == CopyChoice.cancel) return _loadIfNeeded();
    if (choice == CopyChoice.open) {
      Navigator.of(context).popUntil((route) => route.isFirst);
      return widget.services.onBook(mine!);
    }
    final cancel = _cancel = DownloadCancel();
    setState(() {
      _downloading = r.title;
      _progress = (0, 0);
      _lastStep = 0;
    });
    _announcer.say(context, t("Downloading {title}. AbleRead will say how it's going.", {'title': r.title}));
    final temp = await getTemporaryDirectory();
    final file = File(p.join(temp.path, 'sugamya-${DateTime.now().microsecondsSinceEpoch}.zip'));
    var shown = DateTime.now();
    var said = DateTime.now();
    try {
      await widget.services.account.download(r.url, file, (received, total) {
        if (!mounted) return;
        // The bar: a few times a second is plenty.
        final now = DateTime.now();
        if (now.difference(shown).inMilliseconds >= 250 || received == total) {
          shown = now;
          setState(() => _progress = (received, total));
        }
        // Spoken every 10 percent (or every 10 MB when the size isn't known), but no closer
        // together than sayProgressEvery; the title was said at the start.
        final step = downloadStep(received, total);
        final done = total > 0 && received >= total;
        if (done || (step > _lastStep && now.difference(said) >= sayProgressEvery)) {
          _lastStep = step;
          said = now;
          _announcer.say(context, done ? t('{title}: downloaded. Opening it.', {'title': r.title}) : downloadProgressText(received, total));
        }
      }, cancel);
      cancel.check();
      if (mounted) setState(() => _progress = null);
      // The title as the library gives it ("Business study NCERT 11th"), not the file's name.
      final book = await widget.services.store.import(file.path, '${r.title}.zip',
          source: 'sugamya', asked: asked, onCopy: choice == null ? (mine) => askAboutCopy(context, mine) : null);
      if (!mounted) return;
      final got = book.wrappedName;
      if (got != null && sugamyaTitlesDiffer(r.title, got)) {
        AppLog.info('sugamya', 'The library sent a different book: asked for "${r.title}", got "$got".');
        // The app-wide messenger: it stays up over the book that opens next.
        ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(sugamyaWrongBookNote(r.title, got)), duration: const Duration(seconds: 12)));
      }
      Navigator.of(context).popUntil((route) => route.isFirst);
      await widget.services.onBook(book);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _downloading = '';
        _progress = null;
      });
      _loadIfNeeded();
      if (e is AddCancelled) return;
      if (e is DownloadCancelled) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(t('{title}: download cancelled.', {'title': r.title}))));
        return;
      }
      _announcer.say(context, t('Download failed. {error}', {'error': _message(e)}));
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(t('Download failed. {error}', {'error': _message(e)}))));
    } finally {
      if (await file.exists()) await file.delete();
    }
  }

  @override
  Widget build(BuildContext context) {
    final requests = _requests;
    return Scaffold(
      appBar: AppBar(
        title: Text(t('My download requests')),
        actions: [IconButton(tooltip: t('Refresh'), icon: const Icon(Icons.refresh), onPressed: _downloading.isEmpty ? _load : null)],
      ),
      bottomNavigationBar: SugamyaBottom(children: [
        if (_progress case (final received, final total))
          DownloadProgressBar(title: _downloading, received: received, total: total, onCancel: _cancel.cancel),
        AnnouncementRegion(announcer: _announcer),
      ]),
      body: _error != null
          ? ErrorPanel(message: _error!, retryLabel: t('Try again'), onRetry: _load)
          : requests == null
              ? Center(child: CircularProgressIndicator(semanticsLabel: t('Loading')))
              : requests.isEmpty
                  ? Center(
                      child: Padding(
                        padding: const EdgeInsets.all(24),
                        child: Text(t('You have no download requests. Find a book and choose Ask for this book.'), textAlign: TextAlign.center),
                      ),
                    )
                  : ListView(children: [
                      Padding(
                        padding: const EdgeInsets.all(16),
                        child: Text(t('Choose a book that is ready to download it into My books and open it. Download links last 7 days.')),
                      ),
                      for (final r in requests)
                        ResultCard(
                          title: r.title,
                          spoken: [
                            if (r.format.isNotEmpty && r.format != sugamyaNotAvailable) sugamyaFormatLabel(r.format),
                            _downloading == r.title ? t('Downloading…') : _detail(r),
                          ].join('. '),
                          badges: [if (r.format.isNotEmpty && r.format != sugamyaNotAvailable) sugamyaFormatLabel(r.format)],
                          state: _downloading == r.title ? t('Downloading…') : _detail(r),
                          good: r.ready,
                          onTap: _downloading.isEmpty ? () => _choose(r) : null,
                        ),
                    ]),
    );
  }
}

/// How a download request reads in the list.
String _detail(SugamyaRequest r) => switch (r.state) {
      SugamyaRequestState.ready => t('Ready to download'),
      SugamyaRequestState.renew => t('Download link expired. Choose it to download again'),
      SugamyaRequestState.preparing => r.status.isNotEmpty && !RegExp('^available', caseSensitive: false).hasMatch(r.status)
          ? t('Being prepared ({status})', {'status': r.status})
          : t('Being prepared'),
      SugamyaRequestState.expired => t('Download link expired (links last {days} days). Choose it to ask again', {'days': sugamyaLinkDays}),
      SugamyaRequestState.unknown => r.ready ? t('Ready to download') : (r.status.isEmpty ? t('No download link yet') : r.status),
    };

/// The library's replies sometimes lack a full stop ("…available for download").
String _sentence(String text) => RegExp(r'[.!?]$').hasMatch(text.trim()) ? text.trim() : '${text.trim()}.';
