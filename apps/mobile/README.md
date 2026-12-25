# SANAD Mobile (Flutter)

Arabic RTL-first mobile application foundation for field staff and scoped merchant operations.

## Architecture Boundaries

- `lib/core/config/` — Compile-time API endpoint config (`--dart-define=SANAD_API_BASE_URL=...`). No hardcoded secrets.
- `lib/core/theme/` — SANAD design tokens (`SanadTokens`) and Material 3 theme mirroring `docs/DESIGN_SYSTEM.md`.
- `lib/features/foundation/` — Phase 1 foundation status screen.
- Planned Phase 2+ directories: `lib/core/storage/` (Android Keystore / iOS Keychain), `lib/core/network/` (versioned REST client + refresh flow), `lib/features/offline_sync/` (encrypted local queue + idempotency keys), `lib/features/auth/`, `lib/features/registration/`, `lib/features/merchant_portal/`.

## Commands

```bash
flutter pub get
flutter analyze
flutter test
flutter run --dart-define=SANAD_API_BASE_URL=http://10.0.2.2:3000/api/v1
```
