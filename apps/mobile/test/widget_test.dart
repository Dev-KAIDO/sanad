import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sanad_mobile/core/theme/sanad_tokens.dart';
import 'package:sanad_mobile/main.dart';

void main() {
  testWidgets('SanadMobileApp renders RTL Arabic foundation screen with shared tokens',
      (WidgetTester tester) async {
    await tester.pumpWidget(const SanadMobileApp());

    expect(find.text('سند'), findsOneWidget);
    expect(find.text('المرحلة الأولى · التأسيس الهندسي'), findsOneWidget);
    expect(find.text('الحدود المعمارية المخطط لها'), findsOneWidget);

    expect(Directionality.of(tester.element(find.text('سند'))), TextDirection.rtl);

    final theme = Theme.of(tester.element(find.text('سند')));
    expect(theme.colorScheme.primary, SanadTokens.primary);
    expect(theme.scaffoldBackgroundColor, SanadTokens.canvas);
  });
}
