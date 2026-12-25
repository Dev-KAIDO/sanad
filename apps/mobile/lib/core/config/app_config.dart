/// Compile-time environment configuration for SANAD Mobile.
/// Pass `--dart-define=SANAD_API_BASE_URL=https://api.example.org/api/v1` for staging/prod.
/// Never embed secrets or API keys in mobile source code.
abstract final class AppConfig {
  static const String apiBaseUrl = String.fromEnvironment(
    'SANAD_API_BASE_URL',
    defaultValue: 'http://10.0.2.2:3000/api/v1',
  );

  static const String appVersion = '0.1.0';
}
