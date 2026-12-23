import 'package:flutter/material.dart';

/// The declaration every Sugamya Pustakalaya screen carries at the bottom. The same words in every
/// language, as they are a credit; as on Windows (sugamya-browser.ts).
const sugamyaCredit = 'Powered by TCS Access Infinity, a platform of Tata Consultancy Services';

/// The bottom of a Sugamya Pustakalaya screen: what the screen has to say ([children]), then the credit.
class SugamyaBottom extends StatelessWidget {
  const SugamyaBottom({super.key, this.children = const []});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return SafeArea(
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        ...children,
        Container(
          decoration: BoxDecoration(color: scheme.surface, border: Border(top: BorderSide(color: scheme.outlineVariant))),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
          child: Text(sugamyaCredit,
              textDirection: TextDirection.ltr, textAlign: TextAlign.center, style: Theme.of(context).textTheme.bodySmall!.copyWith(color: scheme.onSurface)),
        ),
      ]),
    );
  }
}
