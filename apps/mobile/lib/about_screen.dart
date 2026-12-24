import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import 'app_version.dart';
import 'i18n.dart';
import 'scrolling_page.dart';

/// About AbleRead: the logo and version, Saksham, copyright, the licence and third-party software.
class AboutScreen extends StatelessWidget {
  const AboutScreen({super.key});

  static const sakshamUrl = 'https://saksham.org';
  static const licenceUrl = 'https://www.apache.org/licenses/LICENSE-2.0';
  static const sourceUrl = 'https://github.com/anubhav9001/ableread';
  static const privacyPolicyUrl = 'https://github.com/anubhav9001/ableread/blob/main/docs/privacy-policy.md';

  static const _logo = 'assets/brand/logo.png';

  /// Component, what it is used for, licence. A getter, so it is built in the reader's language.
  static List<(String, String, String)> get _thirdParty => [
        ('Flutter', t('The Android app'), t('BSD 3-Clause')),
        (t('Speech Rule Engine'), t('Reading maths aloud'), t('Apache License 2.0')),
        ('liblouis', t('Braille translation for eBraille'), t('GNU LGPL 2.1 or later')),
        ('xmldom', t('Reading book files'), 'MIT'),
        ('fflate', t('Opening zipped books'), 'MIT'),
      ];

  /// Flutter's licence page lists the Dart packages by itself; these come in the reading page
  /// (assets/web) instead, so they are added here, once.
  static bool _registered = false;
  static void _registerWebLicences() {
    if (_registered) return;
    _registered = true;
    const web = [
      ('Speech Rule Engine', 'Apache License 2.0. https://github.com/Speech-Rule-Engine/speech-rule-engine'),
      ('liblouis', 'GNU Lesser General Public License 2.1 or later. https://liblouis.io'),
      ('xmldom', 'MIT License. https://github.com/xmldom/xmldom'),
      ('fflate', 'MIT License. https://github.com/101arrowz/fflate'),
    ];
    LicenseRegistry.addLicense(() => Stream.fromIterable([
          for (final (name, text) in web) LicenseEntryWithLineBreaks([name], text),
        ]));
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    // Each part on a card, as in Settings.
    Widget part(String title, List<Widget> children) => SettingsGroup(title: title, children: [
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children),
          ),
        ]);
    // Each paragraph is a stop of its own for TalkBack; a card would read as one.
    Widget para(String text) =>
        Semantics(container: true, child: Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Text(text)));
    Widget link(IconData icon, String label, String url) => Padding(
          padding: const EdgeInsets.only(top: 8),
          child: OutlinedButton.icon(
            icon: Icon(icon),
            label: Text(label),
            onPressed: () => launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication),
          ),
        );

    return Scaffold(
      appBar: AppBar(title: Text(t('About AbleRead'))),
      body: ScrollingPage(
        padding: const EdgeInsets.only(bottom: 32),
        children: [
          ColoredBox(
            color: theme.appBarTheme.backgroundColor!,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
              child: Column(children: [
                Image.asset(
                  _logo,
                  width: 96,
                  height: 96,
                  semanticLabel: t('AbleRead logo: an open book shaped as the letter A, with braille, print and sound waves'),
                ),
                const SizedBox(height: 8),
                // The product's name: the same in every language.
                Semantics(
                  header: true,
                  child: Text('AbleRead by Saksham', textAlign: TextAlign.center, style: theme.textTheme.titleLarge!.copyWith(color: Colors.white)),
                ),
                FutureBuilder<String>(
                  future: appVersion,
                  builder: (context, snapshot) =>
                      Text(snapshot.data ?? '', textAlign: TextAlign.center, style: theme.textTheme.titleMedium!.copyWith(color: Colors.white)),
                ),
              ]),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
            child: Text(t('An accessible reader for DAISY and EPUB books, made for screen reader users.')),
          ),
          part(t('Made by Saksham'), [
            para(t('AbleRead is made by Saksham Trust, New Delhi, India.')),
            link(Icons.public, t('Saksham website: saksham.org'), sakshamUrl),
          ]),
          part(t('Copyright and licence'), [
            para(t('Copyright © 2026 Saksham Trust, New Delhi, India.')),
            para(t('AbleRead is free and open-source software under the Apache License, Version 2.0. You may use, copy, change and share it under the terms of that licence. It comes without any warranty.')),
            para(t('"AbleRead" and "Saksham" are names of Saksham Trust. The licence does not give permission to use them, except to say where the software comes from.')),
            link(Icons.gavel_outlined, t('Read the Apache License 2.0'), licenceUrl),
            link(Icons.code, t('Source code on GitHub'), sourceUrl),
            link(Icons.privacy_tip_outlined, t('Privacy policy'), privacyPolicyUrl),
          ]),
          part(t('Third-party software'), [
            para(t('AbleRead includes these open-source components, each under its own licence.')),
            for (final (name, use, licence) in _thirdParty)
              // Read as one item: the component, what it does, its licence.
              MergeSemantics(
                child: ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(name),
                  subtitle: Text('$use. $licence'),
                ),
              ),
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: OutlinedButton.icon(
                icon: const Icon(Icons.description_outlined),
                label: Text(t('All open-source licences')),
                onPressed: () {
                  _registerWebLicences();
                  showLicensePage(
                  context: context,
                  applicationName: 'AbleRead',
                  applicationIcon: Padding(
                    padding: const EdgeInsets.all(8),
                    child: Image.asset(_logo, width: 64, height: 64, excludeFromSemantics: true),
                  ),
                  applicationLegalese: t('Copyright © 2026 Saksham Trust, New Delhi, India.'),
                  );
                },
              ),
            ),
            para(t("Books from Sugamya Pustakalaya are provided by DAISY Forum of India. Each book's copyright stays with its owners.")),
          ]),
        ],
      ),
    );
  }
}
