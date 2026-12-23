import 'package:flutter/material.dart';

/// The name of a text field: its `decoration.label`, in place of `labelText`.
///
/// Flutter gives Android a text field's label as placeholder text (setHintText) and leaves the
/// field without a name (contentDescription), so TalkBack had only a placeholder to read.
/// A tooltip on a field with no value and no label does become the contentDescription, so that
/// is how an empty field is named here. Once there is text, Android reads the text as the
/// field's content, and the name goes with it as an ordinary label.
class FieldLabel extends StatelessWidget {
  const FieldLabel(this.name, {required this.controller, super.key});

  final String name;

  /// The field's own controller: says whether the field is empty.
  final TextEditingController controller;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: controller,
        builder: (context, _) => Semantics(
          tooltip: controller.text.isEmpty ? name : null,
          label: controller.text.isEmpty ? null : name,
          excludeSemantics: true,
          child: Text(name),
        ),
      );
}
