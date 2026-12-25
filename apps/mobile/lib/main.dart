import 'package:flutter/material.dart';
import 'core/theme/sanad_theme.dart';
import 'features/foundation/foundation_home_screen.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const SanadMobileApp());
}

class SanadMobileApp extends StatelessWidget {
  const SanadMobileApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'سند',
      debugShowCheckedModeBanner: false,
      theme: buildSanadTheme(),
      builder: (context, child) {
        return Directionality(
          textDirection: TextDirection.rtl,
          child: child ?? const SizedBox.shrink(),
        );
      },
      home: const FoundationHomeScreen(),
    );
  }
}
