import {
  CreateFamilySchema,
  PERMISSIONS,
  RECORD_STATUSES,
  RECORD_STATUS_LABELS_AR,
  type BeneficiarySummaryDto,
  type CreateFamilyInput,
  type CursorPaginatedResponse,
  type FamilyDetailDto,
  type FamilySummaryDto,
  type RecordStatus,
} from '@sanad/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Eye, Plus, Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  DataTable,
  Dialog,
  Field,
  Input,
  Select,
  Textarea,
  type ColumnDef,
} from '../components/ui';
import { useAuth } from '../features/auth/AuthContext';
import { ApiError, apiRequest } from '../lib/api-client';
import { formatNumberAr } from '../lib/format';
import {
  emptyToNull,
  extractApiError,
  extractZodFieldErrors,
  statusBadgeTone,
} from '../lib/phase2-helpers';

export function FamiliesPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const canWrite = hasPermission(PERMISSIONS.BENEFICIARIES_WRITE);

  const [cursorStack, setCursorStack] = useState<(string | undefined)[]>([undefined]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | RecordStatus>('');
  const [governorateFilter, setGovernorateFilter] = useState('');

  // Create family dialog state
  const [createOpen, setCreateOpen] = useState(false);
  const [familyName, setFamilyName] = useState('');
  const [headSearch, setHeadSearch] = useState('');
  const [headBeneficiaryId, setHeadBeneficiaryId] = useState('');
  const [transferIfAlreadyMember, setTransferIfAlreadyMember] = useState(false);
  const [governorate, setGovernorate] = useState('');
  const [district, setDistrict] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [primaryPhoneRaw, setPrimaryPhoneRaw] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [createdFamily, setCreatedFamily] = useState<FamilyDetailDto | null>(null);

  const currentCursor = cursorStack[cursorStack.length - 1];
  const params = new URLSearchParams({ limit: '15' });
  if (currentCursor) params.set('cursor', currentCursor);
  if (search.trim()) params.set('search', search.trim());
  if (statusFilter) params.set('status', statusFilter);
  if (governorateFilter.trim()) params.set('governorate', governorateFilter.trim());

  const query = useQuery({
    queryKey: ['families', currentCursor ?? 'first', search, statusFilter, governorateFilter],
    queryFn: () =>
      apiRequest<CursorPaginatedResponse<FamilySummaryDto>>(`/families?${params.toString()}`),
  });

  const headCandidatesQuery = useQuery({
    queryKey: ['beneficiaries', 'head-picker', headSearch],
    queryFn: () => {
      const p = new URLSearchParams({ limit: '20', status: 'ACTIVE' });
      if (headSearch.trim()) p.set('search', headSearch.trim());
      return apiRequest<CursorPaginatedResponse<BeneficiarySummaryDto>>(
        `/beneficiaries?${p.toString()}`,
      );
    },
    enabled: createOpen,
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateFamilyInput) =>
      apiRequest<FamilyDetailDto>('/families', { method: 'POST', body: payload }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['families'] });
      void queryClient.invalidateQueries({ queryKey: ['beneficiaries'] });
      void queryClient.invalidateQueries({ queryKey: ['phase2-overview-counts'] });
      setCreatedFamily(res);
      setCreateOpen(false);
      setFamilyName('');
      setHeadSearch('');
      setHeadBeneficiaryId('');
      setTransferIfAlreadyMember(false);
      setGovernorate('');
      setDistrict('');
      setAddressLine('');
      setPrimaryPhoneRaw('');
      setNotes('');
      setFormError(null);
      setFieldErrors({});
      setCursorStack([undefined]);
    },
    onError: (err) => {
      const parsed = extractApiError(err, 'تعذّر إنشاء ملف الأسرة.');
      setFormError(parsed.message);
      setFieldErrors(parsed.fieldErrors);
    },
  });

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const parsed = CreateFamilySchema.safeParse({
      familyName,
      headBeneficiaryId: headBeneficiaryId || null,
      governorate: emptyToNull(governorate),
      district: emptyToNull(district),
      addressLine: emptyToNull(addressLine),
      primaryPhoneRaw: emptyToNull(primaryPhoneRaw),
      notes: emptyToNull(notes),
      transferIfAlreadyMember,
    });

    if (!parsed.success) {
      setFieldErrors(extractZodFieldErrors(parsed.error));
      setFormError('يُرجى التحقق من الحقول المطلوبة قبل الحفظ.');
      return;
    }

    createMutation.mutate(parsed.data);
  };

  const columns: ColumnDef<FamilySummaryDto>[] = [
    {
      key: 'familyCode',
      header: 'رمز الأسرة',
      cell: (row) => (
        <span
          dir="ltr"
          className="inline-block font-mono text-xs font-medium whitespace-nowrap text-ink-secondary"
        >
          {row.familyCode}
        </span>
      ),
    },
    {
      key: 'familyName',
      header: 'اسم الأسرة',
      cell: (row) => (
        <Link
          to={`/families/${row.id}`}
          className="font-medium text-ink hover:text-primary hover:underline"
        >
          {row.familyName}
        </Link>
      ),
    },
    {
      key: 'head',
      header: 'رب الأسرة / الممثل',
      cell: (row) =>
        row.headBeneficiary ? (
          <div className="text-start">
            <Link
              to={`/beneficiaries/${row.headBeneficiary.id}`}
              className="text-xs font-medium text-primary hover:underline"
            >
              {row.headBeneficiary.fullNameRaw}
            </Link>
            <p className="text-start text-[11px] text-ink-muted">
              <span dir="ltr" className="inline-block font-mono whitespace-nowrap">
                {row.headBeneficiary.fileNumber}
              </span>
            </p>
          </div>
        ) : (
          <span className="text-xs text-ink-muted">غير محدد</span>
        ),
    },
    {
      key: 'members',
      header: 'الأفراد النشطون',
      align: 'center',
      cell: (row) => (
        <span className="font-semibold tabular-nums text-ink">
          {formatNumberAr(row.activeMemberCount)}
        </span>
      ),
    },
    {
      key: 'governorate',
      header: 'المحافظة',
      cell: (row) => <span className="text-xs text-ink-secondary">{row.governorate ?? '—'}</span>,
    },
    {
      key: 'status',
      header: 'الحالة',
      cell: (row) => (
        <Badge tone={statusBadgeTone(row.status)} dot>
          {RECORD_STATUS_LABELS_AR[row.status]}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'التفاصيل',
      align: 'end',
      cell: (row) => (
        <Link
          to={`/families/${row.id}`}
          className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-ink-secondary transition-[background-color,color] duration-150 hover:bg-surface-subtle hover:text-ink"
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          عرض
        </Link>
      ),
    },
  ];

  const pageNumber = cursorStack.length;
  const canGoPrev = cursorStack.length > 1;
  const canGoNext = Boolean(query.data?.meta.hasMore && query.data.meta.nextCursor);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-ink">سجل الأسر</h1>
          <p className="text-sm text-ink-secondary">
            إدارة الأسر وممثليها وعضويات الأفراد مع الحفاظ على سجل التنقلات التاريخي دون حذف.
          </p>
        </div>
        {canWrite && (
          <Button
            onClick={() => {
              setFormError(null);
              setFieldErrors({});
              setCreateOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            إنشاء أسرة جديدة
          </Button>
        )}
      </header>

      {createdFamily && (
        <Alert tone="success" title="تم إنشاء ملف الأسرة بنجاح">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p>
              تم إنشاء{' '}
              <Link to={`/families/${createdFamily.id}`} className="font-semibold underline">
                {createdFamily.familyName}
              </Link>{' '}
              (
              <span dir="ltr" className="inline-block font-mono">
                {createdFamily.familyCode}
              </span>
              ).
            </p>
            <Button variant="ghost" size="sm" onClick={() => setCreatedFamily(null)}>
              إخفاء
            </Button>
          </div>
        </Alert>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="بحث في الأسر"
            placeholder="ابحث باسم الأسرة أو رمزها…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCursorStack([undefined]);
            }}
            className="ps-9"
          />
        </div>
        <Select
          aria-label="تصفية حسب الحالة"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as '' | RecordStatus);
            setCursorStack([undefined]);
          }}
        >
          <option value="">كل الحالات</option>
          {RECORD_STATUSES.map((s) => (
            <option key={s} value={s}>
              {RECORD_STATUS_LABELS_AR[s]}
            </option>
          ))}
        </Select>
        <Input
          type="search"
          aria-label="تصفية حسب المحافظة"
          placeholder="تصفية بالمحافظة…"
          value={governorateFilter}
          onChange={(e) => {
            setGovernorateFilter(e.target.value);
            setCursorStack([undefined]);
          }}
        />
      </div>

      {query.isError && (
        <Alert tone="danger">
          {query.error instanceof ApiError ? query.error.detail : 'تعذّر تحميل سجل الأسر.'}
        </Alert>
      )}

      <DataTable
        caption="قائمة الأسر"
        columns={columns}
        rows={query.data?.data ?? []}
        rowKey={(row) => row.id}
        loading={query.isLoading}
        emptyTitle="لا توجد أسر مطابقة"
        emptyDescription="أنشئ أسرة جديدة لبدء ربط المستفيدين وتحديد العلاقات الأسرية."
      />

      {query.data && (
        <nav
          aria-label="التنقل بين صفحات الأسر"
          className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs text-ink-secondary"
        >
          <p className="tabular-nums">
            الصفحة <strong className="font-semibold text-ink">{formatNumberAr(pageNumber)}</strong>{' '}
            · عرض{' '}
            <strong className="font-semibold text-ink">
              {formatNumberAr(query.data.data.length)}
            </strong>{' '}
            أسرة
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={!canGoPrev}
              onClick={() => setCursorStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev))}
              aria-label="الصفحة السابقة"
            >
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              الأحدث
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={!canGoNext}
              onClick={() => {
                const next = query.data?.meta.nextCursor;
                if (next) setCursorStack((prev) => [...prev, next]);
              }}
              aria-label="الصفحة التالية"
            >
              الأقدم
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </nav>
      )}

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="إنشاء أسرة جديدة"
        description="يمكنك تعيين رب الأسرة الآن أو إضافته لاحقًا من صفحة تفاصيل الأسرة."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              إلغاء
            </Button>
            <Button type="submit" form="create-family-form" loading={createMutation.isPending}>
              حفظ الأسرة
            </Button>
          </>
        }
      >
        <form id="create-family-form" onSubmit={handleCreate} className="space-y-4">
          {formError && <Alert tone="danger">{formError}</Alert>}

          <Field htmlFor="fam-name" label="اسم الأسرة" required error={fieldErrors['familyName']}>
            <Input
              id="fam-name"
              value={familyName}
              onChange={(e) => setFamilyName(e.target.value)}
              placeholder="مثال: أسرة أحمد محمد العلي"
              required
            />
          </Field>

          <div className="space-y-2 rounded-md border border-border bg-surface-subtle/40 p-3">
            <Field htmlFor="fam-head-search" label="البحث عن ممثل الأسرة (اختياري)">
              <Input
                id="fam-head-search"
                type="search"
                value={headSearch}
                onChange={(e) => setHeadSearch(e.target.value)}
                placeholder="ابحث بالاسم أو رقم الملف…"
              />
            </Field>
            <Field
              htmlFor="fam-head-select"
              label="رب الأسرة / الممثل"
              error={fieldErrors['headBeneficiaryId']}
            >
              <Select
                id="fam-head-select"
                value={headBeneficiaryId}
                onChange={(e) => setHeadBeneficiaryId(e.target.value)}
              >
                <option value="">بدون تحديد حاليًا</option>
                {(headCandidatesQuery.data?.data ?? []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.fullNameRaw} ({b.fileNumber})
                    {b.currentFamily ? ` — عضو حالي في ${b.currentFamily.familyName}` : ''}
                  </option>
                ))}
              </Select>
            </Field>
            {headBeneficiaryId && (
              <Checkbox
                label="نقل المستفيد تلقائيًا إذا كان عضوًا في أسرة أخرى مع حفظ عضويته السابقة"
                checked={transferIfAlreadyMember}
                onChange={(e) => setTransferIfAlreadyMember(e.target.checked)}
              />
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field htmlFor="fam-governorate" label="المحافظة" error={fieldErrors['governorate']}>
              <Input
                id="fam-governorate"
                value={governorate}
                onChange={(e) => setGovernorate(e.target.value)}
              />
            </Field>
            <Field htmlFor="fam-district" label="المنطقة / القضاء" error={fieldErrors['district']}>
              <Input
                id="fam-district"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
              />
            </Field>
          </div>
          <Field
            htmlFor="fam-phone"
            label="هاتف الأسرة الأساسي"
            error={fieldErrors['primaryPhoneRaw']}
          >
            <Input
              id="fam-phone"
              dir="ltr"
              type="tel"
              value={primaryPhoneRaw}
              onChange={(e) => setPrimaryPhoneRaw(e.target.value)}
            />
          </Field>
          <Field htmlFor="fam-address" label="العنوان التفصيلي" error={fieldErrors['addressLine']}>
            <Input
              id="fam-address"
              value={addressLine}
              onChange={(e) => setAddressLine(e.target.value)}
            />
          </Field>
          <Field htmlFor="fam-notes" label="ملاحظات" error={fieldErrors['notes']}>
            <Textarea
              id="fam-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </Field>
        </form>
      </Dialog>
    </div>
  );
}
