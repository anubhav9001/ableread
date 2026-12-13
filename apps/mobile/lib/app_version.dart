import 'package:flutter/material.dart';
import 'package:package_info_plus/package_info_plus.dart';

import 'i18n.dart';

/// "Version 0.2.0 (build 2)", from pubspec.yaml's `version`, so anyone can tell which build is installed.
final Future<PackageInfo> _info = PackageInfo.fromPlatform();

/// In the reader's language, so made each time it is shown.
Future<String> get appVersion =>
    _info.then((info) => t('Version {version} (build {build})', {'version': info.version, 'build': info.buildNumber}));

class AppVersionText extends StatelessWidget {
  const AppVersionText({super.key, this.textAlign});

  final TextAlign? textAlign;

  @override
  Widget build(BuildContext context) => FutureBuilder<String>(
        future: appVersion,
        builder: (context, snapshot) =>
            Text(snapshot.data ?? '', textAlign: textAlign, style: Theme.of(context).textTheme.bodySmall),
      );
}
