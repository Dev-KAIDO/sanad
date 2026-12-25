import { PERMISSIONS, type PermissionDto, type RoleDto } from '@sanad/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Plus, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  Checkbox,
  CopyableCode,
  Dialog,
  Field,
  Input,
  Skeleton,
  Textarea,
} from '../components/ui';
import { useAuth } from '../features/auth/AuthContext';
import { ApiError, apiRequest } from '../lib/api-client';
import { formatNumberAr } from '../lib/format';

export function RolesPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const canManage = hasPermission(PERMISSIONS.ROLES_MANAGE);

  const [selectedRole, setSelectedRole] = useState<RoleDto | null>(null);
  const [draftPermissions, setDraftPermissions] = useState<string[]>([]);
  const [permError, setPermError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [code, setCode] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [description, setDescription] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  const rolesQuery = useQuery({
    queryKey: ['roles'],
    queryFn: () => apiRequest<RoleDto[]>('/roles'),
  });

  const permissionsQuery = useQuery({
    queryKey: ['permissions'],
    queryFn: () => apiRequest<PermissionDto[]>('/roles/permissions'),
  });

  const updatePermsMutation = useMutation({
    mutationFn: ({ id, permissionCodes }: { id: string; permissionCodes: string[] }) =>
      apiRequest<RoleDto>(`/roles/${id}/permissions`, {
        method: 'PUT',
        body: { permissionCodes },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['roles'] });
      setSelectedRole(null);
      setPermError(null);
    },
    onError: (err) => {
      setPermError(err instanceof ApiError ? err.detail : 'تعذّر تحديث صلاحيات الدور.');
    },
  });

  const createRoleMutation = useMutation({
    mutationFn: () =>
      apiRequest<RoleDto>('/roles', {
        method: 'POST',
        body: {
          code,
          nameAr,
          nameEn,
          description: description.trim() || undefined,
          permissionCodes: [],
        },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['roles'] });
      setCreateOpen(false);
      setCode('');
      setNameAr('');
      setNameEn('');
      setDescription('');
      setCreateError(null);
    },
    onError: (err) => {
      setCreateError(err instanceof ApiError ? err.detail : 'تعذّر إنشاء الدور.');
    },
  });

  const handleOpenPermissions = (role: RoleDto) => {
    setSelectedRole(role);
    setDraftPermissions([...role.permissions]);
    setPermError(null);
  };

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    createRoleMutation.mutate();
  };

  const groupedPermissions = (permissionsQuery.data ?? []).reduce<Record<string, PermissionDto[]>>(
    (acc, perm) => {
      const group = acc[perm.module] ?? [];
      group.push(perm);
      acc[perm.module] = group;
      return acc;
    },
    {},
  );

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-ink">الأدوار والصلاحيات</h1>
          <p className="text-sm text-ink-secondary">
            إدارة التحكم في الوصول القائم على الأدوار (RBAC) مع تطبيق العزل الإلزامي لحسابات التجار.
          </p>
        </div>
        {canManage && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            دور مخصص جديد
          </Button>
        )}
      </header>

      <Alert tone="info" title="ضابط أمني إلزامي: عزل حسابات التجار">
        لا يُسمح أبدًا بمنح دور التاجر صلاحيات الوصول إلى سجلات المستفيدين أو إدارة المستخدمين أو
        الأدوار أو سجلات التدقيق. يُطبّق هذا الضابط في الخادم والاختبارات الآلية.
      </Alert>

      {rolesQuery.isError && (
        <Alert tone="danger">
          {rolesQuery.error instanceof ApiError ? rolesQuery.error.detail : 'تعذّر تحميل الأدوار.'}
        </Alert>
      )}

      {rolesQuery.isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i}>
              <CardBody className="space-y-3">
                <Skeleton className="h-5 w-36" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-24" />
              </CardBody>
            </Card>
          ))}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {(rolesQuery.data ?? []).map((role) => (
            <Card key={role.id} className="flex flex-col">
              <CardHeader>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle>{role.nameAr}</CardTitle>
                    {role.isSystem && <Badge tone="neutral">دور نظام</Badge>}
                    {role.code === 'merchant' && (
                      <Badge tone="warning" dot>
                        معزول
                      </Badge>
                    )}
                  </div>
                  <CopyableCode value={role.code} />
                </div>
                <Badge tone="primary">{formatNumberAr(role.userCount)} مستخدم</Badge>
              </CardHeader>
              <CardBody className="flex flex-1 flex-col justify-between gap-4">
                <div className="space-y-3">
                  {role.description && (
                    <p className="text-sm text-ink-secondary">{role.description}</p>
                  )}
                  <div>
                    <p className="mb-1.5 text-xs font-medium text-ink-muted">
                      الصلاحيات الممنوحة ({formatNumberAr(role.permissions.length)})
                    </p>
                    {role.permissions.length === 0 ? (
                      <p className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        لا توجد صلاحيات إدارية ممنوحة في هذه المرحلة.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {role.permissions.map((perm) => (
                          <span
                            key={perm}
                            dir="ltr"
                            className="rounded border border-border bg-surface-subtle px-2 py-0.5 font-mono text-[11px] text-ink-secondary"
                          >
                            {perm}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {canManage && (
                  <div className="flex justify-end border-t border-border pt-3">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleOpenPermissions(role)}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      تعديل الصلاحيات
                    </Button>
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {/* Edit Permissions Dialog */}
      <Dialog
        open={Boolean(selectedRole)}
        onClose={() => setSelectedRole(null)}
        size="lg"
        title={selectedRole ? `صلاحيات دور: ${selectedRole.nameAr}` : 'تعديل الصلاحيات'}
        description="تُحفظ التغييرات مع توثيق فوري في سجل التدقيق غير القابل للتعديل."
        footer={
          <>
            <Button variant="secondary" onClick={() => setSelectedRole(null)}>
              إلغاء
            </Button>
            <Button
              loading={updatePermsMutation.isPending}
              onClick={() => {
                if (!selectedRole) return;
                updatePermsMutation.mutate({
                  id: selectedRole.id,
                  permissionCodes: draftPermissions,
                });
              }}
            >
              حفظ الصلاحيات
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {permError && <Alert tone="danger">{permError}</Alert>}
          {Object.entries(groupedPermissions).map(([moduleName, perms]) => (
            <fieldset key={moduleName} className="space-y-2 rounded-md border border-border p-3">
              <legend dir="ltr" className="px-1 font-mono text-xs font-semibold text-ink-secondary">
                {moduleName}
              </legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {perms.map((perm) => {
                  const disabledForMerchant =
                    selectedRole?.code === 'merchant' && perm.forbiddenForMerchants;
                  return (
                    <Checkbox
                      key={perm.code}
                      id={`perm-${perm.code}`}
                      disabled={disabledForMerchant}
                      label={perm.nameAr}
                      description={
                        disabledForMerchant
                          ? `${perm.code} — محظور للتجار`
                          : perm.isReserved
                            ? `${perm.code} — محجوز لمرحلة قادمة`
                            : perm.code
                      }
                      checked={draftPermissions.includes(perm.code)}
                      onChange={(e) => {
                        setDraftPermissions((prev) =>
                          e.target.checked
                            ? [...prev, perm.code]
                            : prev.filter((c) => c !== perm.code),
                        );
                      }}
                    />
                  );
                })}
              </div>
            </fieldset>
          ))}
        </div>
      </Dialog>

      {/* Create Custom Role Dialog */}
      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="إنشاء دور مخصص"
        description="بعد إنشاء الدور يمكنك إسناد الصلاحيات المسموحة له من بطاقته."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              إلغاء
            </Button>
            <Button type="submit" form="create-role-form" loading={createRoleMutation.isPending}>
              إنشاء الدور
            </Button>
          </>
        }
      >
        <form id="create-role-form" onSubmit={handleCreateSubmit} className="space-y-4">
          {createError && <Alert tone="danger">{createError}</Alert>}
          <Field
            htmlFor="role-code"
            label="رمز الدور (إنجليزي)"
            required
            hint="أحرف إنجليزية صغيرة وأرقام وشرطة سفلية فقط (مثال: field_supervisor)."
          >
            <Input
              id="role-code"
              dir="ltr"
              className="text-start font-mono"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="field_supervisor"
              required
            />
          </Field>
          <Field htmlFor="role-name-ar" label="الاسم بالعربية" required>
            <Input
              id="role-name-ar"
              value={nameAr}
              onChange={(e) => setNameAr(e.target.value)}
              placeholder="مشرف ميداني…"
              required
            />
          </Field>
          <Field htmlFor="role-name-en" label="الاسم بالإنجليزية" required>
            <Input
              id="role-name-en"
              dir="ltr"
              className="text-start"
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              placeholder="Field Supervisor"
              required
            />
          </Field>
          <Field htmlFor="role-desc" label="الوصف">
            <Textarea
              id="role-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="نطاق مسؤولية الدور…"
            />
          </Field>
        </form>
      </Dialog>
    </div>
  );
}
