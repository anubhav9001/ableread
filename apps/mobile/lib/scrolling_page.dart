import 'package:flutter/widgets.dart';

/// A screen's content that scrolls as one page, for forms and settings: unlike a ListView,
/// TalkBack does not read it as a list, so it says no "in list" and no number after each field,
/// button or spacer (issue 14). Lists of things (books, search results) stay ListViews.
class ScrollingPage extends StatelessWidget {
  const ScrollingPage({super.key, this.padding, required this.children});

  final EdgeInsetsGeometry? padding;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => SingleChildScrollView(
        padding: padding,
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children),
      );
}
