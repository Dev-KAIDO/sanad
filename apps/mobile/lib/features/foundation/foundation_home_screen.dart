import 'package:flutter/material.dart';
import '../../core/config/app_config.dart';
import '../../core/theme/sanad_tokens.dart';

class _ArchitectureBoundary {
  const _ArchitectureBoundary({
    required this.title,
    required this.phase,
    required this.description,
    required this.icon,
  });

  final String title;
  final String phase;
  final String description;
  final IconData icon;
}

const List<_ArchitectureBoundary> _boundaries = [
  _ArchitectureBoundary(
    title: 'الهوية والصلاحيات الآمنة',
    phase: 'المرحلة 1–2',
    description: 'تخزين الرموز في Keystore/Keychain مع عزل كامل لحسابات التجار.',
    icon: Icons.verified_user_outlined,
  ),
  _ArchitectureBoundary(
    title: 'التسجيل الميداني للأسر',
    phase: 'المرحلة 2',
    description: 'إدخال الأسماء العربية كما هي مع منع الدمج التلقائي.',
    icon: Icons.groups_outlined,
  ),
  _ArchitectureBoundary(
    title: 'صرف القسائم للمستحقين',
    phase: 'المرحلة 4',
    description: 'عمليات صرف ذرّية باستخدام مفتاح عدم التكرار (Idempotency).',
    icon: Icons.qr_code_scanner_outlined,
  ),
  _ArchitectureBoundary(
    title: 'المزامنة دون اتصال',
    phase: 'المرحلة 4',
    description: 'قائمة انتظار محلية مشفرة ومراجعة بشرية عند تعارض السجلات.',
    icon: Icons.sync_outlined,
  ),
];

class FoundationHomeScreen extends StatelessWidget {
  const FoundationHomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final textTheme = Theme.of(context).textTheme;

    return Scaffold(
      appBar: AppBar(
        title: const Row(
          children: [
            _BrandMark(),
            SizedBox(width: SanadTokens.space3),
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'سند',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
                ),
                Text(
                  'تطبيق العمل الميداني والتجار',
                  style: TextStyle(fontSize: 11, color: SanadTokens.inkMuted),
                ),
              ],
            ),
          ],
        ),
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(SanadTokens.space4),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(SanadTokens.space6),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: SanadTokens.space3,
                        vertical: SanadTokens.space1,
                      ),
                      decoration: BoxDecoration(
                        color: SanadTokens.primarySoft,
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(
                          color: SanadTokens.primary.withValues(alpha: 0.2),
                        ),
                      ),
                      child: const Text(
                        'المرحلة الأولى · التأسيس الهندسي',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                          color: SanadTokens.primary,
                        ),
                      ),
                    ),
                    const SizedBox(height: SanadTokens.space4),
                    Text(
                      'بنية تطبيق الهاتف جاهزة للمراحل القادمة',
                      style: textTheme.headlineSmall,
                    ),
                    const SizedBox(height: SanadTokens.space2),
                    Text(
                      'يطبق هذا الأساس هوية التصميم الموحدة لمنصة سند مع دعم أصيل لاتجاه العربية (RTL) وفصل واضح لطبقة الشبكة والتخزين الآمن دون بيانات وهمية.',
                      style: textTheme.bodySmall,
                    ),
                    const SizedBox(height: SanadTokens.space4),
                    const Divider(color: SanadTokens.border, height: 1),
                    const SizedBox(height: SanadTokens.space3),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text('نقطة اتصال API', style: textTheme.bodySmall),
                        const Flexible(
                          child: Directionality(
                            textDirection: TextDirection.ltr,
                            child: Text(
                              AppConfig.apiBaseUrl,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontFamily: 'monospace',
                                fontSize: 11,
                                color: SanadTokens.ink,
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: SanadTokens.space6),
            Text('الحدود المعمارية المخطط لها', style: textTheme.titleMedium),
            const SizedBox(height: SanadTokens.space3),
            for (final item in _boundaries) ...[
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(SanadTokens.space4),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Container(
                        width: 40,
                        height: 40,
                        decoration: BoxDecoration(
                          color: SanadTokens.surfaceSubtle,
                          borderRadius: BorderRadius.circular(SanadTokens.radiusMd),
                          border: Border.all(color: SanadTokens.border),
                        ),
                        child: Icon(
                          item.icon,
                          size: 20,
                          color: SanadTokens.primary,
                        ),
                      ),
                      const SizedBox(width: SanadTokens.space3),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    item.title,
                                    style: const TextStyle(
                                      fontSize: 14,
                                      fontWeight: FontWeight.w600,
                                      color: SanadTokens.ink,
                                    ),
                                  ),
                                ),
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 8,
                                    vertical: 2,
                                  ),
                                  decoration: BoxDecoration(
                                    color: SanadTokens.surfaceSubtle,
                                    borderRadius: BorderRadius.circular(999),
                                    border: Border.all(color: SanadTokens.border),
                                  ),
                                  child: Text(
                                    item.phase,
                                    style: const TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.w500,
                                      color: SanadTokens.inkSecondary,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: SanadTokens.space1),
                            Text(item.description, style: textTheme.bodySmall),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: SanadTokens.space3),
            ],
          ],
        ),
      ),
    );
  }
}

class _BrandMark extends StatelessWidget {
  const _BrandMark();

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 34,
      height: 34,
      decoration: BoxDecoration(
        color: SanadTokens.primary,
        borderRadius: BorderRadius.circular(SanadTokens.radiusMd),
      ),
      child: const Icon(
        Icons.layers_outlined,
        size: 19,
        color: SanadTokens.primaryForeground,
      ),
    );
  }
}
