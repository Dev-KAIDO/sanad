import {
  CreateBeneficiarySchema,
  GENDERS,
  GENDER_LABELS_AR,
  NATIONAL_ID_TYPES,
  NATIONAL_ID_TYPE_LABELS_AR,
  PERMISSIONS,
  RECORD_STATUSES,
  RECORD_STATUS_LABELS_AR,
  RELATIONSHIP_TYPE_LABELS_AR,
  type BeneficiarySummaryDto,
  type CreateBeneficiaryInput,
  type CreateBeneficiaryResponseDto,
  type CursorPaginatedResponse,
  type Gender,
  type NationalIdType,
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

interface BeneficiaryFormState {
  firstName: string;
  fatherName: string;
  grandfatherName: string;
  familyName: string;
  gender: Gender;
  dateOfBirth: string;
  nationalIdType: '' | NationalIdType;
  nationalIdRaw: string;
  phoneRaw: string;
  alternatePhoneRaw: string;
  governorate: string;
  district: string;
  addressLine: string;
  notes: string;
}

const INITIAL_FORM: BeneficiaryFormState = {
  firstName: '',
  fatherName: '',
  grandfatherName: '',
  familyName: '',
  gender: 'UNKNOWN',
  dateOfBirth: '',
  nationalIdType: '',
  nationalIdRaw: '',
  phoneRaw: '',
  alternatePhoneRaw: '',
  governorate: '',
  district: '',
  addressLine: '',
  notes: '',
};

export function BeneficiariesPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const canWrite = hasPermission(PERMISSIONS.BENEFICIARIES_WRITE);

  const [cursorStack, setCursorStack] = useState<(string | undefined)[]>([undefined]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | RecordStatus>('');
  const [genderFilter, setGenderFilter] = useState<'' | Gender>('');
  const [governorateFilter, setGovernorateFilter] = useState('');
  const [hasFamilyFilter, setHasFamilyFilter] = useState<'' | 'true' | 'false'>('');

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState<BeneficiaryFormState>(INITIAL_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [lastCreated, setLastCreated] = useState<CreateBeneficiaryResponseDto | null>(null);

  const currentCursor = cursorStack[cursorStack.length - 1];
  const params = new URLSearchParams({ limit: '15' });
  if (currentCursor) params.set('cursor', currentCursor);
  if (search.trim()) params.set('search', search.trim());
  if (statusFilter) params.set('status', statusFilter);
  if (genderFilter) params.set('gender', genderFilter);
  if (governorateFilter.trim()) params.set('governorate', governorateFilter.trim());
  if (hasFamilyFilter) params.set('hasFamily', hasFamilyFilter);

  const query = useQuery({
    queryKey: [
      'beneficiaries',
      currentCursor ?? 'first',
      search,
      statusFilter,
      genderFilter,
      governorateFilter,
      hasFamilyFilter,
    ],
    queryFn: () =>
      apiRequest<CursorPaginatedResponse<BeneficiarySummaryDto>>(
        `/beneficiaries?${params.toString()}`,
      ),
  });

  const resetPaging = () => setCursorStack([undefined]);

  const createMutation = useMutation({
    mutationFn: (payload: CreateBeneficiaryInput) =>
      apiRequest<CreateBeneficiaryResponseDto>('/beneficiaries', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['beneficiaries'] });
      void queryClient.invalidateQueries({ queryKey: ['phase2-overview-counts'] });
      void queryClient.invalidateQueries({ queryKey: ['duplicate-candidates'] });
      setLastCreated(res);
      setCreateOpen(false);
      setForm(INITIAL_FORM);
      setFormError(null);
      setFieldErrors({});
      resetPaging();
    },
    onError: (err) => {
      const parsed = extractApiError(err, 'تعذّر تسجيل المستفيد، يُرجى المحاولة مجددًا.');
      setFormError(parsed.message);
      setFieldErrors(parsed.fieldErrors);
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const parsed = CreateBeneficiarySchema.safeParse({
      firstName: form.firstName,
      fatherName: form.fatherName,
      grandfatherName: emptyToNull(form.grandfatherName),
      familyName: form.familyName,
      gender: form.gender,
      dateOfBirth: emptyToNull(form.dateOfBirth),
      nationalIdType: form.nationalIdType || null,
      nationalIdRaw: emptyToNull(form.nationalIdRaw),
      phoneRaw: emptyToNull(form.phoneRaw),
      alternatePhoneRaw: emptyToNull(form.alternatePhoneRaw),
      governorate: emptyToNull(form.governorate),
      district: emptyToNull(form.district),
      addressLine: emptyToNull(form.addressLine),
      notes: emptyToNull(form.notes),
    });

    if (!parsed.success) {
      setFieldErrors(extractZodFieldErrors(parsed.error));
      setFormError('يُرجى تصحيح الحقول المحددة قبل الحفظ.');
      return;
    }

    createMutation.mutate(parsed.data);
  };

  const columns: ColumnDef<BeneficiarySummaryDto>[] = [
    {
      key: 'fileNumber',
      header: 'رقم الملف',
      cell: (row) => (
        <span
          dir="ltr"
          className="inline-block font-mono text-xs font-medium whitespace-nowrap text-ink-secondary"
        >
          {row.fileNumber}
        </span>
      ),
    },
    {
      key: 'fullName',
      header: 'الاسم الكامل',
      cell: (row) => (
        <div className="min-w-0">
          <Link
            to={`/beneficiaries/${row.id}`}
            className="font-medium text-ink hover:text-primary hover:underline"
          >
            {row.fullNameRaw}
          </Link>
          <p className="text-start text-xs text-ink-muted">
            {GENDER_LABELS_AR[row.gender]}
            {row.phoneRaw ? (
              <>
                {' · '}
                <span dir="ltr" className="inline-block tabular-nums">
                  {row.phoneRaw}
                </span>
              </>
            ) : null}
          </p>
        </div>
      ),
    },
    {
      key: 'nationalId',
      header: 'رقم الوثيقة',
      cell: (row) =>
        row.nationalIdRaw ? (
          <div className="text-start">
            <span dir="ltr" className="inline-block font-mono text-xs text-ink tabular-nums">
              {row.nationalIdRaw}
            </span>
            {row.nationalIdType && (
              <p className="text-[11px] text-ink-muted">
                {NATIONAL_ID_TYPE_LABELS_AR[row.nationalIdType]}
              </p>
            )}
          </div>
        ) : (
          <span className="text-xs text-ink-muted">—</span>
        ),
    },
    {
      key: 'family',
      header: 'الأسرة',
      cell: (row) =>
        row.currentFamily ? (
          <div className="text-start">
            <Link
              to={`/families/${row.currentFamily.id}`}
              className="text-xs font-medium text-primary hover:underline"
            >
              {row.currentFamily.familyName}
            </Link>
            <p className="text-[11px] text-ink-muted">
              {RELATIONSHIP_TYPE_LABELS_AR[row.currentFamily.relationshipType]}
            </p>
          </div>
        ) : (
          <span className="text-xs text-ink-muted">غير مرتبط بأسرة</span>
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
          to={`/beneficiaries/${row.id}`}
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
          <h1 className="text-2xl font-semibold text-ink">سجل المستفيدين</h1>
          <p className="text-sm text-ink-secondary">
            إدارة الأفراد بأسمائهم القانونية المحفوظة حرفيًا مع بحث عربي مُطبّع وترقيم بالمؤشر (Keyset
            Cursor).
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
            تسجيل مستفيد جديد
          </Button>
        )}
      </header>

      {lastCreated && (
        <Alert
          tone={lastCreated.potentialDuplicatesCount > 0 ? 'warning' : 'success'}
          title={
            lastCreated.potentialDuplicatesCount > 0
              ? 'تم حفظ المستفيد مع تنبيه اشتباه بتكرار محتمل'
              : 'تم تسجيل المستفيد بنجاح'
          }
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p>
              تم إنشاء ملف{' '}
              <Link
                to={`/beneficiaries/${lastCreated.beneficiary.id}`}
                className="font-semibold underline"
              >
                {lastCreated.beneficiary.fullNameRaw}
              </Link>{' '}
              (
              <span dir="ltr" className="inline-block font-mono">
                {lastCreated.beneficiary.fileNumber}
              </span>
              ).
              {lastCreated.potentialDuplicatesCount > 0 && (
                <>
                  {' '}
                  تم رصد{' '}
                  <strong className="tabular-nums">
                    {formatNumberAr(lastCreated.potentialDuplicatesCount)}
                  </strong>{' '}
                  حالة اشتباه تتطلب مراجعة بشرية. لن يتم الدمج أو الحذف تلقائيًا.
                </>
              )}
            </p>
            <div className="flex items-center gap-2">
              {lastCreated.potentialDuplicatesCount > 0 && (
                <Link
                  to={`/duplicates?beneficiaryId=${lastCreated.beneficiary.id}`}
                  className="text-xs font-semibold underline"
                >
                  فتح مراجعة التكرارات
                </Link>
              )}
              <Button variant="ghost" size="sm" onClick={() => setLastCreated(null)}>
                إخفاء
              </Button>
            </div>
          </div>
        </Alert>
      )}

      {/* Search & Filter Bar */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="relative sm:col-span-2">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="بحث في المستفيدين"
            placeholder="ابحث بالاسم أو الهوية أو الهاتف…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              resetPaging();
            }}
            className="ps-9"
          />
        </div>
        <Input
          type="search"
          aria-label="تصفية حسب المحافظة"
          placeholder="تصفية بالمحافظة…"
          value={governorateFilter}
          onChange={(e) => {
            setGovernorateFilter(e.target.value);
            resetPaging();
          }}
        />
        <Select
          aria-label="تصفية حسب الحالة"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as '' | RecordStatus);
            resetPaging();
          }}
        >
          <option value="">كل الحالات</option>
          {RECORD_STATUSES.map((s) => (
            <option key={s} value={s}>
              {RECORD_STATUS_LABELS_AR[s]}
            </option>
          ))}
        </Select>
        <Select
          aria-label="تصفية حسب الجنس"
          value={genderFilter}
          onChange={(e) => {
            setGenderFilter(e.target.value as '' | Gender);
            resetPaging();
          }}
        >
          <option value="">الجنس: الكل</option>
          {GENDERS.map((g) => (
            <option key={g} value={g}>
              {GENDER_LABELS_AR[g]}
            </option>
          ))}
        </Select>
        <Select
          aria-label="تصفية حسب الارتباط الأسري"
          value={hasFamilyFilter}
          onChange={(e) => {
            setHasFamilyFilter(e.target.value as '' | 'true' | 'false');
            resetPaging();
          }}
        >
          <option value="">الارتباط بأسرة: الكل</option>
          <option value="true">مرتبط بأسرة حالية</option>
          <option value="false">غير مرتبط بأسرة</option>
        </Select>
      </div>

      {query.isError && (
        <Alert tone="danger">
          {query.error instanceof ApiError ? query.error.detail : 'تعذّر تحميل سجل المستفيدين.'}
        </Alert>
      )}

      <DataTable
        caption="قائمة المستفيدين"
        columns={columns}
        rows={query.data?.data ?? []}
        rowKey={(row) => row.id}
        loading={query.isLoading}
        emptyTitle="لا توجد ملفات مستفيدين مطابقة"
        emptyDescription="جرّب تعديل معايير البحث أو سجّل مستفيدًا جديدًا للبدء."
      />

      {query.data && (
        <nav
          aria-label="التنقل بين صفحات المستفيدين"
          className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs text-ink-secondary"
        >
          <p className="tabular-nums">
            الصفحة <strong className="font-semibold text-ink">{formatNumberAr(pageNumber)}</strong>{' '}
            · عرض{' '}
            <strong className="font-semibold text-ink">
              {formatNumberAr(query.data.data.length)}
            </strong>{' '}
            سجل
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

      {/* Create Beneficiary Dialog */}
      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="تسجيل مستفيد جديد"
        description="تُحفظ الأسماء القانونية كما أُدخلت حرفيًا وتُولَّد مفاتيح بحث عربية مُطبَّعة مع فحص استشاري للتكرارات."
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              إلغاء
            </Button>
            <Button type="submit" form="create-beneficiary-form" loading={createMutation.isPending}>
              حفظ المستفيد
            </Button>
          </>
        }
      >
        <form id="create-beneficiary-form" onSubmit={handleSubmit} className="space-y-4">
          {formError && <Alert tone="danger">{formError}</Alert>}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              htmlFor="ben-first-name"
              label="الاسم الأول"
              required
              error={fieldErrors['firstName']}
            >
              <Input
                id="ben-first-name"
                value={form.firstName}
                onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))}
                placeholder="مثال: أحمد"
                required
              />
            </Field>
            <Field
              htmlFor="ben-father-name"
              label="اسم الأب"
              required
              error={fieldErrors['fatherName']}
            >
              <Input
                id="ben-father-name"
                value={form.fatherName}
                onChange={(e) => setForm((f) => ({ ...f, fatherName: e.target.value }))}
                placeholder="مثال: محمد"
                required
              />
            </Field>
            <Field
              htmlFor="ben-grandfather-name"
              label="اسم الجد"
              error={fieldErrors['grandfatherName']}
            >
              <Input
                id="ben-grandfather-name"
                value={form.grandfatherName}
                onChange={(e) => setForm((f) => ({ ...f, grandfatherName: e.target.value }))}
                placeholder="اختياري"
              />
            </Field>
            <Field
              htmlFor="ben-family-name"
              label="اسم العائلة"
              required
              error={fieldErrors['familyName']}
            >
              <Input
                id="ben-family-name"
                value={form.familyName}
                onChange={(e) => setForm((f) => ({ ...f, familyName: e.target.value }))}
                placeholder="مثال: العلي"
                required
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field htmlFor="ben-gender" label="الجنس" error={fieldErrors['gender']}>
              <Select
                id="ben-gender"
                value={form.gender}
                onChange={(e) => setForm((f) => ({ ...f, gender: e.target.value as Gender }))}
              >
                {GENDERS.map((g) => (
                  <option key={g} value={g}>
                    {GENDER_LABELS_AR[g]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field htmlFor="ben-dob" label="تاريخ الميلاد" error={fieldErrors['dateOfBirth']}>
              <Input
                id="ben-dob"
                type="date"
                dir="ltr"
                value={form.dateOfBirth}
                onChange={(e) => setForm((f) => ({ ...f, dateOfBirth: e.target.value }))}
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field htmlFor="ben-id-type" label="نوع الوثيقة" error={fieldErrors['nationalIdType']}>
              <Select
                id="ben-id-type"
                value={form.nationalIdType}
                onChange={(e) =>
                  setForm((f) => ({ ...f, nationalIdType: e.target.value as '' | NationalIdType }))
                }
              >
                <option value="">بدون وثيقة حاليًا</option>
                {NATIONAL_ID_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {NATIONAL_ID_TYPE_LABELS_AR[t]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field htmlFor="ben-id-raw" label="رقم الوثيقة" error={fieldErrors['nationalIdRaw']}>
              <Input
                id="ben-id-raw"
                dir="ltr"
                value={form.nationalIdRaw}
                onChange={(e) => setForm((f) => ({ ...f, nationalIdRaw: e.target.value }))}
                placeholder="مثال: 1098765432"
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field htmlFor="ben-phone" label="رقم الهاتف الأساسي" error={fieldErrors['phoneRaw']}>
              <Input
                id="ben-phone"
                dir="ltr"
                type="tel"
                value={form.phoneRaw}
                onChange={(e) => setForm((f) => ({ ...f, phoneRaw: e.target.value }))}
                placeholder="+9639..."
              />
            </Field>
            <Field
              htmlFor="ben-alt-phone"
              label="هاتف بديل"
              error={fieldErrors['alternatePhoneRaw']}
            >
              <Input
                id="ben-alt-phone"
                dir="ltr"
                type="tel"
                value={form.alternatePhoneRaw}
                onChange={(e) => setForm((f) => ({ ...f, alternatePhoneRaw: e.target.value }))}
                placeholder="اختياري"
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field htmlFor="ben-governorate" label="المحافظة" error={fieldErrors['governorate']}>
              <Input
                id="ben-governorate"
                value={form.governorate}
                onChange={(e) => setForm((f) => ({ ...f, governorate: e.target.value }))}
              />
            </Field>
            <Field htmlFor="ben-district" label="المنطقة / القضاء" error={fieldErrors['district']}>
              <Input
                id="ben-district"
                value={form.district}
                onChange={(e) => setForm((f) => ({ ...f, district: e.target.value }))}
              />
            </Field>
          </div>

          <Field htmlFor="ben-address" label="العنوان التفصيلي" error={fieldErrors['addressLine']}>
            <Input
              id="ben-address"
              value={form.addressLine}
              onChange={(e) => setForm((f) => ({ ...f, addressLine: e.target.value }))}
            />
          </Field>

          <Field htmlFor="ben-notes" label="ملاحظات" error={fieldErrors['notes']}>
            <Textarea
              id="ben-notes"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </Field>
        </form>
      </Dialog>
    </div>
  );
}
