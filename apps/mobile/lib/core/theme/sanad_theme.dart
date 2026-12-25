import 'package:flutter/material.dart';
import 'sanad_tokens.dart';

ThemeData buildSanadTheme() {
  const colorScheme = ColorScheme(
    brightness: Brightness.light,
    primary: SanadTokens.primary,
    onPrimary: SanadTokens.primaryForeground,
    primaryContainer: SanadTokens.primarySoft,
    onPrimaryContainer: SanadTokens.primary,
    secondary: SanadTokens.inkSecondary,
    onSecondary: SanadTokens.surface,
    surface: SanadTokens.surface,
    onSurface: SanadTokens.ink,
    error: SanadTokens.danger,
    onError: SanadTokens.surface,
    outline: SanadTokens.borderStrong,
    outlineVariant: SanadTokens.border,
  );

  return ThemeData(
    useMaterial3: true,
    colorScheme: colorScheme,
    scaffoldBackgroundColor: SanadTokens.canvas,
    appBarTheme: const AppBarTheme(
      backgroundColor: SanadTokens.surface,
      foregroundColor: SanadTokens.ink,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      shape: Border(
        bottom: BorderSide(color: SanadTokens.border),
      ),
    ),
    cardTheme: CardThemeData(
      color: SanadTokens.surface,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(SanadTokens.radiusLg),
        side: const BorderSide(color: SanadTokens.border),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: SanadTokens.primary,
        foregroundColor: SanadTokens.primaryForeground,
        minimumSize: const Size.fromHeight(SanadTokens.minTouchTarget),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(SanadTokens.radiusMd),
        ),
        textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: SanadTokens.ink,
        side: const BorderSide(color: SanadTokens.borderStrong),
        minimumSize: const Size.fromHeight(SanadTokens.minTouchTarget),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(SanadTokens.radiusMd),
        ),
        textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w500),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: SanadTokens.surface,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(SanadTokens.radiusMd),
        borderSide: const BorderSide(color: SanadTokens.borderStrong),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(SanadTokens.radiusMd),
        borderSide: const BorderSide(color: SanadTokens.borderStrong),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(SanadTokens.radiusMd),
        borderSide: const BorderSide(color: SanadTokens.primary, width: 1.5),
      ),
    ),
    textTheme: const TextTheme(
      headlineSmall: TextStyle(
        fontSize: 22,
        fontWeight: FontWeight.w600,
        height: 1.35,
        color: SanadTokens.ink,
      ),
      titleMedium: TextStyle(
        fontSize: 16,
        fontWeight: FontWeight.w600,
        height: 1.4,
        color: SanadTokens.ink,
      ),
      bodyMedium: TextStyle(
        fontSize: 14,
        fontWeight: FontWeight.w400,
        height: 1.6,
        color: SanadTokens.ink,
      ),
      bodySmall: TextStyle(
        fontSize: 12,
        fontWeight: FontWeight.w400,
        height: 1.5,
        color: SanadTokens.inkSecondary,
      ),
    ),
  );
}
