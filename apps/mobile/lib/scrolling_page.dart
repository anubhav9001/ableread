import 'package:flutter/material.dart';

/// Content that scrolls as one page, for forms, settings, menus and details: unlike a ListView,
/// TalkBack does not read it as a list, so it says no "in list" and no number after each field,
/// button or spacer (issue 14). Lists of things (books, search results) stay ListViews.
class ScrollingPage extends StatelessWidget {
  const ScrollingPage({super.key, this.controller, this.padding, required this.children});

  final ScrollController? controller;
  final EdgeInsetsGeometry? padding;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => SingleChildScrollView(
        controller: controller,
        // Its end stays clear of the phone's own buttons, as a ListView's does.
        padding: (padding ?? EdgeInsets.zero).add(EdgeInsets.only(bottom: MediaQuery.paddingOf(context).bottom)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children),
      );
}

/// A group of settings: its heading, a line on what it is for, and the settings on a card.
class SettingsGroup extends StatelessWidget {
  const SettingsGroup({super.key, required this.title, this.about, required this.children});

  final String title;
  final String? about;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 20, 16, 0),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Semantics(header: true, child: Text(title, style: theme.textTheme.titleMedium!.copyWith(color: theme.colorScheme.primary))),
        if (about != null) Text(about!, style: theme.textTheme.bodySmall),
        const SizedBox(height: 8),
        Card(clipBehavior: Clip.antiAlias, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children)),
      ]),
    );
  }
}
