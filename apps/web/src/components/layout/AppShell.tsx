import { PERMISSIONS, type HealthResponseDto } from '@sanad/shared';
import { useQuery } from '@tanstack/react-query';
import {
  FileText,
  Home,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Palette,
  Scale,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../features/auth/AuthContext';
import { apiRequest } from '../../lib/api-client';
import { cn } from '../../lib/format';
import { Badge, Button } from '../ui';

interface NavEntry {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
  permission?: string;
}

const NAV_ITEMS: NavEntry[] = [
  { to: '/', label: 'نظرة عامة', icon: LayoutDashboard, end: true },
  {
    to: '/beneficiaries',
    label: 'المستفيدون',
    icon: UserCheck,
    permission: PERMISSIONS.BENEFICIARIES_READ,
  },
  { to: '/families', label: 'الأسر', icon: Home, permission: PERMISSIONS.BENEFICIARIES_READ },
  {
    to: '/duplicates',
    label: 'مراجعة التكرارات',
    icon: Scale,
    permission: PERMISSIONS.BENEFICIARIES_READ,
  },
  { to: '/users', label: 'المستخدمون', icon: Users, permission: PERMISSIONS.USERS_READ },
  {
    to: '/roles',
    label: 'الأدوار والصلاحيات',
    icon: ShieldCheck,
    permission: PERMISSIONS.ROLES_READ,
  },
  {
    to: '/audit-logs',
    label: 'سجل التدقيق',
    icon: FileText,
    permission: PERMISSIONS.AUDIT_LOGS_READ,
  },
  { to: '/design-system', label: 'نظام التصميم', icon: Palette },
];

export function SanadMark({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground',
        className,
      )}
      aria-hidden="true"
    >
      <Layers className="h-5 w-5" strokeWidth={1.75} />
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout, hasPermission } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: () => apiRequest<HealthResponseDto>('/health', { skipAuthRefresh: true }),
    refetchInterval: 30_000,
    retry: 1,
  });

  const visibleNav = NAV_ITEMS.filter((item) => !item.permission || hasPermission(item.permission));

  const sidebarContent = (
    <div className="flex h-full flex-col bg-surface">
      <div className="flex h-[60px] items-center justify-between border-b border-border px-4">
        <div className="flex items-center gap-2.5">
          <SanadMark className="h-8 w-8" />
          <div className="min-w-0 leading-tight">
            <p className="text-sm font-semibold text-ink">سند</p>
            <p className="truncate text-[11px] text-ink-muted">إدارة العمل الإنساني</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="إغلاق القائمة"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-secondary hover:bg-surface-subtle lg:hidden"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <nav aria-label="التنقل الرئيسي" className="flex-1 space-y-1 overflow-y-auto p-3">
        {visibleNav.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={() => setDrawerOpen(false)}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium',
                'transition-[background-color,color] duration-150',
                isActive
                  ? 'bg-primary-soft text-primary'
                  : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink',
              )
            }
          >
            <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-border p-3">
        <div className="rounded-md border border-border bg-surface-subtle/60 p-3">
          <p className="truncate text-sm font-medium text-ink">{user?.fullName}</p>
          <p className="truncate text-start text-xs text-ink-muted">
            <span dir="ltr" className="inline-block">
              {user?.email}
            </span>
          </p>
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <Badge tone="neutral">{user?.roles[0]?.nameAr ?? 'حساب'}</Badge>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void logout()}
              aria-label="تسجيل الخروج"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              خروج
            </Button>
          </div>
        </div>
      </div>
    </div>
  );

  const dbConnected = healthQuery.data?.database === 'connected';

  return (
    <div className="min-h-screen bg-canvas">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground"
      >
        تخطي إلى المحتوى الرئيسي
      </a>

      {/* Desktop RTL Sidebar (inline-start = right) */}
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-[252px] border-e border-border lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="القائمة الرئيسية"
        >
          <div
            className="fixed inset-0 bg-ink/40"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 start-0 z-50 w-[268px] border-e border-border shadow-[var(--shadow-overlay)]">
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="flex min-h-screen flex-col lg:ps-[252px]">
        <header className="sticky top-0 z-20 flex h-[60px] items-center justify-between gap-4 border-b border-border bg-surface px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="فتح القائمة"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border text-ink-secondary hover:bg-surface-subtle lg:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="text-sm font-medium text-ink-secondary">
              <span className="hidden sm:inline">منصة سند لإدارة العمل الإنساني</span>
              <span className="font-semibold text-ink sm:hidden">سند</span>
            </span>
          </div>

          <div className="flex items-center gap-3">
            <Badge
              tone={healthQuery.isLoading ? 'neutral' : dbConnected ? 'success' : 'danger'}
              dot
            >
              {healthQuery.isLoading
                ? 'جاري الفحص…'
                : dbConnected
                  ? 'قاعدة البيانات متصلة'
                  : 'تعذّر الاتصال بالخادم'}
            </Badge>
          </div>
        </header>

        <main id="main-content" className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
