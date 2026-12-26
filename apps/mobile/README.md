# SANAD Mobile (Flutter)

Arabic RTL-first mobile application foundation for field staff and scoped merchant operations.

## Architecture Boundaries

- `lib/core/config/` — Compile-time API endpoint config (`--dart-define=SANAD_API_BASE_URL=...`). No hardcoded secrets.
- `lib/core/theme/` — SANAD design tokens (`SanadTokens`) and Material 3 theme mirroring `docs/DESIGN_SYSTEM.md`.
- `lib/features/foundation/` — Phase 1 foundation status screen.
- Planned Phase 2+ directories: `lib/core/storage/` (Android Keystore / iOS Keychain), `lib/core/network/` (versioned REST client + refresh flow), `lib/features/offline_sync/` (encrypted local queue + idempotency keys), `lib/features/auth/`, `lib/features/registration/`, `lib/features/merchant_portal/`.

## Supported SDK & Upgrade Note

- **Pinned SDK:** Flutter `3.47.8` / Dart `3.13.7` (matches `.github/workflows/ci.yml` and `AGENTS.md`).
- **Analyzer Policy:** `analysis_options.yaml` keeps `package:flutter_lints/flutter.yaml` unmodified without suppressing `deprecated_member_use`.
- **Flutter `3.50+` Migration Note:** Flutter `3.50` deprecates `package:flutter/material.dart` in favor of `package:material_ui/material_ui.dart` (deprecated after `v3.47.0-0.0.pre`). Migrate imports only as part of a deliberate synchronized local + CI SDK upgrade.

## Commands

```bash
flutter pub get
flutter analyze
flutter test
flutter run --dart-define=SANAD_API_BASE_URL=http://10.0.2.2:3000/api/v1
```
