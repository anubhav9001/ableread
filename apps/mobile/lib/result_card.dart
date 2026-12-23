import 'package:flutter/material.dart';

import 'book_cover.dart';
import 'i18n.dart';
import 'text_direction.dart';

/// A book in an online library's list: one thing to tap, that opens it. TalkBack hears the title and
/// [spoken]; on screen that is the author, and the language, format and size as badges.
class ResultCard extends StatelessWidget {
  const ResultCard({
    super.key,
    required this.title,
    required this.spoken,
    this.author = '',
    this.badges = const [],
    this.state = '',
    this.good = false,
    required this.onTap,
  });

  final String title;
  final String spoken;
  final String author;
  final List<String> badges;

  /// "In My books", "Ready to download", "Being prepared".
  final String state;

  /// The state is one to act on or be glad of: shown in green (the words always say it too).
  final bool good;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final text = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
      child: Card(
        clipBehavior: Clip.antiAlias,
        // The InkWell is outside, so that keyboard focus is on the node that has the name.
        child: InkWell(
          onTap: onTap,
          child: Semantics(
            button: true,
            enabled: onTap != null,
            label: [title, if (spoken.isNotEmpty) spoken].join('\n'),
            excludeSemantics: true,
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                SizedBox(width: 48, height: 68, child: MadeCover(title: title)),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    BookText(title, style: text.titleMedium),
                    if (author.isNotEmpty) BookText(author, style: text.bodySmall!.copyWith(color: scheme.onSurfaceVariant), maxLines: 2, overflow: TextOverflow.ellipsis),
                    if (badges.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 6),
                        child: Wrap(spacing: 6, runSpacing: 6, children: [
                          for (final badge in badges)
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 2),
                              decoration: BoxDecoration(color: scheme.surfaceContainerHighest, borderRadius: BorderRadius.circular(99)),
                              child: Text(badge, style: text.bodySmall!.copyWith(color: scheme.onSurface)),
                            ),
                        ]),
                      ),
                    if (state.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 6),
                        child: Text(state,
                            style: text.bodySmall!.copyWith(fontWeight: FontWeight.w600, color: good ? scheme.tertiary : scheme.onSurface)),
                      ),
                  ]),
                ),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}

/// A filter that is on; a tap takes it off.
class RemovableFilter extends StatelessWidget {
  const RemovableFilter({super.key, required this.name, required this.onRemove});

  final String name;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) => ActionChip(
        avatar: const Icon(Icons.close, size: 18),
        tooltip: t('Remove this filter'),
        label: Text(name, semanticsLabel: t('Filter on: {name}. Remove', {'name': name})),
        onPressed: onRemove,
      );
}
