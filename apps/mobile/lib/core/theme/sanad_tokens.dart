import 'package:flutter/material.dart';

/// SANAD Design System tokens mirrored from docs/DESIGN_SYSTEM.md and apps/web.
/// Single visual source of truth across Web Admin and Mobile Field App.
abstract final class SanadTokens {
  // Neutrals
  static const Color canvas = Color(0xFFF7F6F2);
  static const Color surface = Color(0xFFFFFFFF);
  static const Color surfaceSubtle = Color(0xFFF1F0EB);
  static const Color border = Color(0xFFDEDCD5);
  static const Color borderStrong = Color(0xFFBCB9B0);

  // Typography Ink
  static const Color ink = Color(0xFF161A20);
  static const Color inkSecondary = Color(0xFF464E59);
  static const Color inkMuted = Color(0xFF636A73);

  // Brand — Deep Humanitarian Teal / Cedar
  static const Color primary = Color(0xFF125C58);
  static const Color primaryHover = Color(0xFF0D4A47);
  static const Color primarySoft = Color(0xFFE5F1EF);
  static const Color primaryForeground = Color(0xFFFBFEFE);

  // Semantic Status
  static const Color success = Color(0xFF1F6B43);
  static const Color successSoft = Color(0xFFE7F5EC);
  static const Color warning = Color(0xFF80530F);
  static const Color warningSoft = Color(0xFFFAF1DF);
  static const Color danger = Color(0xFFA12622);
  static const Color dangerSoft = Color(0xFFFAEAEA);
  static const Color info = Color(0xFF245582);
  static const Color infoSoft = Color(0xFFEBF1F8);

  // Radii & Spacing
  static const double radiusSm = 6;
  static const double radiusMd = 8;
  static const double radiusLg = 12;

  static const double space1 = 4;
  static const double space2 = 8;
  static const double space3 = 12;
  static const double space4 = 16;
  static const double space6 = 24;
  static const double space8 = 32;

  // Minimum accessible touch target (Material 3 / Android)
  static const double minTouchTarget = 48;
}
