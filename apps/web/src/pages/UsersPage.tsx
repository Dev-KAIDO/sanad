import {
  ACCOUNT_TYPE_LABELS_AR,
  CreateUserSchema,
  PERMISSIONS,
  type AccountType,
  type PaginatedResponse,
  type RoleDto,
  type UserSummaryDto,
} from '@sanad/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  DataTable,
  Dialog,
  Field,
  Input,
  Pagination,
  Select,
  type ColumnDef,
} from '../components/ui';
import { useAuth } from '../features/auth/AuthContext';
import { ApiError, apiRequest } from '../lib/api-client';
import { formatDateTimeAr } from '../lib/format';

export function UsersPage() {
  const { user: currentUser, hasPermission } = useAuth();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [accountTypeFilter, setAccountTypeFilter] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);

  // Create form state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accountType, setAccountType] = useState<AccountType>('STAFF');
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const params = new URLSearchParams({ page: String(page), limit: '10' });
  if (search.trim()) params.set('search', search.trim());
  if (accountTypeFilter) params.set('accountType', accountTypeFilter);

  const usersQuery = useQuery({
    queryKey: ['users', page, search, accountTypeFilter],
    queryFn: () => apiRequest<PaginatedResponse<UserSummaryDto>>(`/users?${params.toString()}`),
  });

  const rolesQuery = useQuery({
    queryKey: ['roles'],
    queryFn: () => apiRequest<RoleDto[]>('/roles'),
    enabled: hasPermission(PERMISSIONS.ROLES_READ),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiRequest<UserSummaryDto>(`/users/${id}`, {
        method: 'PATCH',
        body: { isActive },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: {
      fullName: string;
      email: string;
      password: string;
      accountType: AccountType;
      roleIds: string[];
    }) =>
      apiRequest<UserSummaryDto>('/users', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      setDialogOpen(false);
      setFullName('');
      setEmail('');
      setPassword('');
      setAccountType('STAFF');
      setSelectedRoleIds([]);
      setFormError(null);
      setFieldErrors({});
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        setFormError(err.detail);
        if (err.fieldErrors) {
          const next: Record<string, string> = {};
          for (const [key, msgs] of Object.entries(err.fieldErrors)) {
            if (msgs[0]) next[key] = msgs[0];
          }
          setFieldErrors(next);
        }
      } else {
        setFormError('تعذّر إنشاء الحساب، يُرجى المحاولة مجددًا.');
      }
    },
  });

  const canCreate = hasPermission(PERMISSIONS.USERS_CREATE);
  const canUpdate = hasPermission(PERMISSIONS.USERS_UPDATE);

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const parsed = CreateUserSchema.safeParse({
      fullName,
      email,
      password,
      accountType,
      roleIds: selectedRoleIds,
      mustChangePassword: true,
    });

    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!next[key]) next[key] = issue.message;
      }
      setFieldErrors(next);
      return;
    }

    createMutation.mutate(parsed.data);
  };

  const columns: ColumnDef<UserSummaryDto>[] = [
    {
      key: 'name',
      header: 'المستخدم',
      cell: (row) => (
        <div className="min-w-0">
          <p className="font-medium text-ink">{row.fullName}</p>
          <p className="text-start text-xs text-ink-muted">
            <span dir="ltr" className="inline-block">
              {row.email}
            </span>
          </p>
        </div>
      ),
    },
    {
      key: 'accountType',
      header: 'نوع الحساب',
      cell: (row) => (
        <Badge tone={row.accountType === 'MERCHANT' ? 'warning' : 'info'}>
          {ACCOUNT_TYPE_LABELS_AR[row.accountType]}
        </Badge>
      ),
    },
    {
      key: 'roles',
      header: 'الأدوار',
      cell: (row) => (
        <div className="flex flex-wrap gap-1">
          {row.roles.map((r) => (
            <Badge key={r.id} tone="neutral">
              {r.nameAr}
            </Badge>
          ))}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'الحالة',
      cell: (row) => (
        <Badge tone={row.isActive ? 'success' : 'danger'} dot>
          {row.isActive ? 'نشط' : 'معطّل'}
        </Badge>
      ),
    },
    {
      key: 'lastLogin',
      header: 'آخر دخول',
      cell: (row) => (
        <span className="text-xs text-ink-secondary tabular-nums">
          {formatDateTimeAr(row.lastLoginAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'إجراء',
      align: 'end',
      cell: (row) =>
        canUpdate && row.id !== currentUser?.id ? (
          <Button
            variant="secondary"
            size="sm"
            loading={toggleMutation.isPending && toggleMutation.variables?.id === row.id}
            onClick={() => toggleMutation.mutate({ id: row.id, isActive: !row.isActive })}
          >
            {row.isActive ? 'تعطيل' : 'تفعيل'}
          </Button>
        ) : (
          <span className="text-xs text-ink-muted">—</span>
        ),
    },
  ];

  const availableRoles = (rolesQuery.data ?? []).filter((role) =>
    accountType === 'MERCHANT' ? role.code === 'merchant' : role.code !== 'merchant',
  );

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-ink">إدارة المستخدمين</h1>
          <p className="text-sm text-ink-secondary">
            قائمة الحسابات المؤسسية والتجار مع ترقيم صفحات من جهة الخادم وتطبيق عزل الأدوار.
          </p>
        </div>
        {canCreate && (
          <Button onClick={() => setDialogOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            إضافة مستخدم
          </Button>
        )}
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[240px] flex-1 sm:max-w-sm">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="بحث في المستخدمين"
            placeholder="بحث بالاسم أو البريد الإلكتروني…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="ps-9"
          />
        </div>
        <div className="w-44">
          <Select
            aria-label="تصفية حسب نوع الحساب"
            value={accountTypeFilter}
            onChange={(e) => {
              setAccountTypeFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">جميع الأنواع</option>
            <option value="STAFF">موظف</option>
            <option value="MERCHANT">تاجر</option>
            <option value="SYSTEM">نظام</option>
          </Select>
        </div>
      </div>

      {usersQuery.isError && (
        <Alert tone="danger">
          {usersQuery.error instanceof ApiError
            ? usersQuery.error.detail
            : 'تعذّر تحميل قائمة المستخدمين.'}
        </Alert>
      )}

      <DataTable
        caption="جدول مستخدمي منصة سند"
        columns={columns}
        rows={usersQuery.data?.data ?? []}
        rowKey={(row) => row.id}
        loading={usersQuery.isLoading}
      />

      {usersQuery.data && (
        <Pagination
          page={usersQuery.data.meta.page}
          totalPages={usersQuery.data.meta.totalPages}
          total={usersQuery.data.meta.total}
          limit={usersQuery.data.meta.limit}
          onPageChange={setPage}
        />
      )}

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="إنشاء حساب مستخدم جديد"
        description="تُفرض سياسة عزل التجار تلقائيًا ولا يمكن ربط حساب تاجر بأدوار إدارية."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialogOpen(false)}>
              إلغاء
            </Button>
            <Button type="submit" form="create-user-form" loading={createMutation.isPending}>
              حفظ الحساب
            </Button>
          </>
        }
      >
        <form id="create-user-form" onSubmit={handleCreate} className="space-y-4">
          {formError && <Alert tone="danger">{formError}</Alert>}

          <Field htmlFor="user-name" label="الاسم الكامل" required error={fieldErrors['fullName']}>
            <Input
              id="user-name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="الاسم الرباعي…"
              aria-invalid={Boolean(fieldErrors['fullName'])}
            />
          </Field>

          <Field
            htmlFor="user-email"
            label="البريد الإلكتروني"
            required
            error={fieldErrors['email']}
          >
            <Input
              id="user-email"
              type="email"
              dir="ltr"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="staff@sanad.org…"
              className="text-start"
              aria-invalid={Boolean(fieldErrors['email'])}
            />
          </Field>

          <Field
            htmlFor="user-password"
            label="كلمة المرور المبدئية"
            required
            hint="12 حرفًا على الأقل وتتضمن أحرفًا كبيرة وصغيرة وأرقامًا."
            error={fieldErrors['password']}
          >
            <Input
              id="user-password"
              type="password"
              dir="ltr"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="text-start"
              aria-invalid={Boolean(fieldErrors['password'])}
            />
          </Field>

          <Field htmlFor="user-type" label="نوع الحساب" required>
            <Select
              id="user-type"
              value={accountType}
              onChange={(e) => {
                setAccountType(e.target.value as AccountType);
                setSelectedRoleIds([]);
              }}
            >
              <option value="STAFF">موظف</option>
              <option value="MERCHANT">تاجر (حساب معزول)</option>
            </Select>
          </Field>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-ink">الأدوار الممنوحة *</legend>
            {fieldErrors['roleIds'] && (
              <p role="alert" className="text-xs font-medium text-danger">
                {fieldErrors['roleIds']}
              </p>
            )}
            <div className="space-y-1.5 rounded-md border border-border bg-surface-subtle/40 p-3">
              {availableRoles.map((role) => (
                <Checkbox
                  key={role.id}
                  id={`role-${role.id}`}
                  label={role.nameAr}
                  description={role.description ?? role.code}
                  checked={selectedRoleIds.includes(role.id)}
                  onChange={(e) => {
                    setSelectedRoleIds((prev) =>
                      e.target.checked ? [...prev, role.id] : prev.filter((id) => id !== role.id),
                    );
                  }}
                />
              ))}
            </div>
          </fieldset>
        </form>
      </Dialog>
    </div>
  );
}
