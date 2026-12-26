import { PERMISSIONS, type PermissionCode } from '@sanad/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { Alert, Spinner } from './components/ui';
import { AuthProvider, useAuth } from './features/auth/AuthContext';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { BeneficiariesPage } from './pages/BeneficiariesPage';
import { BeneficiaryDetailPage } from './pages/BeneficiaryDetailPage';
import { DesignSystemPage } from './pages/DesignSystemPage';
import { DuplicateReviewPage } from './pages/DuplicateReviewPage';
import { FamiliesPage } from './pages/FamiliesPage';
import { FamilyDetailPage } from './pages/FamilyDetailPage';
import { LoginPage } from './pages/LoginPage';
import { OverviewPage } from './pages/OverviewPage';
import { RolesPage } from './pages/RolesPage';
import { UsersPage } from './pages/UsersPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function ProtectedRoute({
  permission,
  children,
}: {
  permission?: PermissionCode;
  children: ReactNode;
}) {
  const { user, isBootstrapping, hasPermission } = useAuth();

  if (isBootstrapping) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-ink-secondary">
        <div className="flex items-center gap-3 text-sm">
          <Spinner size="md" label="جاري التحقق من الجلسة…" />
          جاري التحقق من الجلسة…
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (permission && !hasPermission(permission)) {
    return (
      <AppShell>
        <Alert tone="danger" title="غير مصرّح بالوصول">
          لا تملك الصلاحية المطلوبة (
          <span dir="ltr" className="font-mono">
            {permission}
          </span>
          ) لعرض هذه الصفحة.
        </Alert>
      </AppShell>
    );
  }

  return <AppShell>{children}</AppShell>;
}

function DesignSystemRoute() {
  const { user, isBootstrapping } = useAuth();
  if (isBootstrapping) return <DesignSystemPage />;
  return user ? (
    <AppShell>
      <DesignSystemPage />
    </AppShell>
  ) : (
    <DesignSystemPage />
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/design-system" element={<DesignSystemRoute />} />
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <OverviewPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/beneficiaries"
              element={
                <ProtectedRoute permission={PERMISSIONS.BENEFICIARIES_READ}>
                  <BeneficiariesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/beneficiaries/:id"
              element={
                <ProtectedRoute permission={PERMISSIONS.BENEFICIARIES_READ}>
                  <BeneficiaryDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/families"
              element={
                <ProtectedRoute permission={PERMISSIONS.BENEFICIARIES_READ}>
                  <FamiliesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/families/:id"
              element={
                <ProtectedRoute permission={PERMISSIONS.BENEFICIARIES_READ}>
                  <FamilyDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/duplicates"
              element={
                <ProtectedRoute permission={PERMISSIONS.BENEFICIARIES_READ}>
                  <DuplicateReviewPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/users"
              element={
                <ProtectedRoute permission={PERMISSIONS.USERS_READ}>
                  <UsersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/roles"
              element={
                <ProtectedRoute permission={PERMISSIONS.ROLES_READ}>
                  <RolesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/audit-logs"
              element={
                <ProtectedRoute permission={PERMISSIONS.AUDIT_LOGS_READ}>
                  <AuditLogsPage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
