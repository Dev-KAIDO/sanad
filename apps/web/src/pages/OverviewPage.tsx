import {
  PERMISSIONS,
  type AuditLogDto,
  type HealthResponseDto,
  type OrganizationDto,
  type PaginatedResponse,
  type RoleDto,
  type UserSummaryDto,
} from '@sanad/shared';
import { useQuery } from '@tanstack/react-query';
import { Building2, FileText, ShieldCheck, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge, Card, CardBody, CardHeader, CardTitle, Skeleton } from '../components/ui';
import { useAuth } from '../features/auth/AuthContext';
import { apiRequest } from '../lib/api-client';
import { formatDateTimeAr, formatNumberAr } from '../lib/format';

const PLANNED_DOMAINS = [
  {
    name: 'المستفيدون والأسر',
    phase: 'المرحلة 2',
    desc: 'التسجيل ومفاتيح البحث العربية ومنع الدمج التلقائي.',
  },
  {
    name: 'العلاقات الأسرية',
    phase: 'المرحلة 2',
    desc: 'ربط أفراد الأسرة وتاريخ العلاقات دون حلقات دائرية.',
  },
  {
    name: 'البرامج والاستحقاقات',
    phase: 'المرحلة 3',
    desc: 'قواعد الأهلية المؤرّخة ودورات إصدار الاستحقاق.',
  },
  {
    name: 'التوزيع والتجار',
    phase: 'المرحلة 4',
    desc: 'صرف القسائم الذرّي وبوابة تاجر معزولة الصلاحيات.',
  },
  {
    name: 'المزامنة دون اتصال',
    phase: 'المرحلة 4',
    desc: 'قائمة عمليات ميدانية متكررة الأمان (Idempotent).',
  },
  {
    name: 'المخزون والمشتريات والمالية',
    phase: 'المرحلة 5',
    desc: 'قيود حركة مخزون ومالية غير قابلة للتعديل.',
  },
];

export function OverviewPage() {
  const { user, hasPermission } = useAuth();

  const orgQuery = useQuery({
    queryKey: ['organization'],
    queryFn: () => apiRequest<OrganizationDto>('/organization'),
    enabled: hasPermission(PERMISSIONS.ORGANIZATION_READ),
  });

  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: () => apiRequest<HealthResponseDto>('/health', { skipAuthRefresh: true }),
  });

  const usersCountQuery = useQuery({
    queryKey: ['users', 'count'],
    queryFn: () => apiRequest<PaginatedResponse<UserSummaryDto>>('/users?page=1&limit=1'),
    enabled: hasPermission(PERMISSIONS.USERS_READ),
  });

  const rolesQuery = useQuery({
    queryKey: ['roles'],
    queryFn: () => apiRequest<RoleDto[]>('/roles'),
    enabled: hasPermission(PERMISSIONS.ROLES_READ),
  });

  const auditCountQuery = useQuery({
    queryKey: ['audit-logs', 'count'],
    queryFn: () => apiRequest<PaginatedResponse<AuditLogDto>>('/audit-logs?page=1&limit=1'),
    enabled: hasPermission(PERMISSIONS.AUDIT_LOGS_READ),
  });

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-ink">مرحبًا، {user?.fullName}</h1>
          <p className="text-sm text-ink-secondary">
            ملخص حالة البنية الأساسية لمنصة سند (المرحلة الأولى — التأسيس الهندسي فقط).
          </p>
        </div>
        <Badge tone="primary" dot>
          الإصدار التأسيسي 0.1.0
        </Badge>
      </header>

      {/* Real Database-Backed Summary Cards */}
      <section
        aria-label="مؤشرات البنية الأساسية"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <Card>
          <CardBody className="space-y-2">
            <div className="flex items-center justify-between text-ink-muted">
              <span className="text-xs font-medium">المنظمة المركزية</span>
              <Building2 className="h-4 w-4" aria-hidden="true" />
            </div>
            {orgQuery.isLoading ? (
              <Skeleton className="h-6 w-32" />
            ) : (
              <p className="truncate text-base font-semibold text-ink">
                {orgQuery.data?.nameAr ?? '—'}
              </p>
            )}
            <p className="text-xs text-ink-muted">
              حالة قاعدة البيانات:{' '}
              <span className="font-medium text-ink">
                {healthQuery.data?.database === 'connected' ? 'متصلة' : 'غير متصلة'}
              </span>
            </p>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-2">
            <div className="flex items-center justify-between text-ink-muted">
              <span className="text-xs font-medium">حسابات المستخدمين</span>
              <Users className="h-4 w-4" aria-hidden="true" />
            </div>
            {usersCountQuery.isLoading ? (
              <Skeleton className="h-7 w-16" />
            ) : (
              <p className="text-2xl font-semibold tabular-nums text-ink">
                {usersCountQuery.data ? formatNumberAr(usersCountQuery.data.meta.total) : '—'}
              </p>
            )}
            {hasPermission(PERMISSIONS.USERS_READ) && (
              <Link
                to="/users"
                className="inline-block text-xs font-medium text-primary hover:underline"
              >
                إدارة المستخدمين
              </Link>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-2">
            <div className="flex items-center justify-between text-ink-muted">
              <span className="text-xs font-medium">الأدوار المعرّفة</span>
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </div>
            {rolesQuery.isLoading ? (
              <Skeleton className="h-7 w-16" />
            ) : (
              <p className="text-2xl font-semibold tabular-nums text-ink">
                {rolesQuery.data ? formatNumberAr(rolesQuery.data.length) : '—'}
              </p>
            )}
            {hasPermission(PERMISSIONS.ROLES_READ) && (
              <Link
                to="/roles"
                className="inline-block text-xs font-medium text-primary hover:underline"
              >
                استعراض الصلاحيات
              </Link>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-2">
            <div className="flex items-center justify-between text-ink-muted">
              <span className="text-xs font-medium">أحداث سجل التدقيق</span>
              <FileText className="h-4 w-4" aria-hidden="true" />
            </div>
            {auditCountQuery.isLoading ? (
              <Skeleton className="h-7 w-16" />
            ) : (
              <p className="text-2xl font-semibold tabular-nums text-ink">
                {auditCountQuery.data ? formatNumberAr(auditCountQuery.data.meta.total) : '—'}
              </p>
            )}
            {hasPermission(PERMISSIONS.AUDIT_LOGS_READ) && (
              <Link
                to="/audit-logs"
                className="inline-block text-xs font-medium text-primary hover:underline"
              >
                فتح سجل التدقيق
              </Link>
            )}
          </CardBody>
        </Card>
      </section>

      {/* Architecture Boundaries (honest status — not clickable fake modules) */}
      <Card>
        <CardHeader>
          <CardTitle>الحدود المعمارية للوحدات المستقبلية</CardTitle>
          <Badge tone="neutral">خارج نطاق المرحلة الأولى</Badge>
        </CardHeader>
        <CardBody>
          <p className="mb-4 text-sm text-ink-secondary">
            تم توثيق حدود الوحدات التالية في البنية المعمارية لتُضاف بشكل مستقل في المراحل القادمة
            دون إعادة هيكلة الأساس الحالي.
          </p>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {PLANNED_DOMAINS.map((domain) => (
              <div
                key={domain.name}
                className="rounded-md border border-border bg-surface-subtle/50 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-ink">{domain.name}</p>
                  <Badge tone="neutral">{domain.phase}</Badge>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">{domain.desc}</p>
              </div>
            ))}
          </div>
          {orgQuery.data && (
            <p className="mt-4 border-t border-border pt-3 text-xs text-ink-muted tabular-nums">
              آخر تحديث لإعدادات المنظمة: {formatDateTimeAr(orgQuery.data.updatedAt)} · المنطقة
              الزمنية: <span dir="ltr">{orgQuery.data.timezone}</span>
            </p>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
