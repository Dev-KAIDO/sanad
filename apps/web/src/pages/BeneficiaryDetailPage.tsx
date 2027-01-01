import {
  ArchiveRecordSchema,
  DUPLICATE_CONFIDENCE_LABELS_AR,
  DUPLICATE_REVIEW_STATUS_LABELS_AR,
  GENDERS,
  GENDER_LABELS_AR,
  NATIONAL_ID_TYPES,
  NATIONAL_ID_TYPE_LABELS_AR,
  PERMISSIONS,
  RECORD_STATUS_LABELS_AR,
  RELATIONSHIP_TYPE_LABELS_AR,
  UpdateBeneficiarySchema,
  type BeneficiaryDetailDto,
  type Gender,
  type NationalIdType,
  type UpdateBeneficiaryInput,
} from '@sanad/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArrowRight, Edit3, RefreshCw, ShieldAlert } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  Checkbox,
  Dialog,
  Field,
  Input,
  Select,
  Skeleton,
  Textarea,
} from '../components/ui';
import { useAuth } from '../features/auth/AuthContext';
import { ApiError, apiRequest } from '../lib/api-client';
import { formatDateTimeAr, formatNumberAr } from '../lib/format';
import {
  confidenceBadgeTone,
  emptyToNull,
  extractApiError,
  extractZodFieldErrors,
  formatIsoDateAr,
  reviewStatusBadgeTone,
  statusBadgeTone,
} from '../lib/phase2-helpers';

export function BeneficiaryDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const canWrite = hasPermission(PERMISSIONS.BENEFICIARIES_WRITE);

  const [editOpen, setEditOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'warning'; text: string } | null>(
    null,
  );

  // Edit state
  const [firstName, setFirstName] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [grandfatherName, setGrandfatherName] = useState('');
  const [familyName, setFamilyName] = useState('');
  const [gender, setGender] = useState<Gender>('UNKNOWN');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [nationalIdType, setNationalIdType] = useState<'' | NationalIdType>('');
  const [nationalIdRaw, setNationalIdRaw] = useState('');
  const [phoneRaw, setPhoneRaw] = useState('');
  const [alternatePhoneRaw, setAlternatePhoneRaw] = useState('');
  const [governorate, setGovernorate] = useState('');
  const [district, setDistrict] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [notes, setNotes] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [editFieldErrors, setEditFieldErrors] = useState<Record<string, string>>({});

  // Archive state
  const [archiveReason, setArchiveReason] = useState('');
  const [allowHeadless, setAllowHeadless] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['beneficiary', id],
    queryFn: () => apiRequest<BeneficiaryDetailDto>(`/beneficiaries/${id}`),
    enabled: Boolean(id),
  });

  const openEditDialog = (b: BeneficiaryDetailDto) => {
    setFirstName(b.firstName);
    setFatherName(b.fatherName);
    setGrandfatherName(b.grandfatherName ?? '');
    setFamilyName(b.familyName);
    setGender(b.gender);
    setDateOfBirth(b.dateOfBirth ?? '');
    setNationalIdType(b.nationalIdType ?? '');
    setNationalIdRaw(b.nationalIdRaw ?? '');
    setPhoneRaw(b.phoneRaw ?? '');
    setAlternatePhoneRaw(b.alternatePhoneRaw ?? '');
    setGovernorate(b.governorate ?? '');
    setDistrict(b.district ?? '');
    setAddressLine(b.addressLine ?? '');
    setNotes(b.notes ?? '');
    setEditError(null);
    setEditFieldErrors({});
    setEditOpen(true);
  };

  const updateMutation = useMutation({
    mutationFn: (payload: UpdateBeneficiaryInput) =>
      apiRequest<BeneficiaryDetailDto>(`/beneficiaries/${id}`, {
        method: 'PATCH',
        body: payload,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['beneficiary', id] });
      void queryClient.invalidateQueries({ queryKey: ['beneficiaries'] });
      void queryClient.invalidateQueries({ queryKey: ['duplicate-candidates'] });
      setEditOpen(false);
      setFeedback({ tone: 'success', text: 'تم تحديث بيانات المستفيد بنجاح.' });
    },
    onError: (err) => {
      const parsed = extractApiError(err, 'تعذّر تحديث بيانات المستفيد.');
      setEditError(parsed.message);
      setEditFieldErrors(parsed.fieldErrors);
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (payload: { version: number; reason: string; allowHeadlessFamily?: boolean }) =>
      apiRequest<BeneficiaryDetailDto>(`/beneficiaries/${id}/archive`, {
        method: 'POST',
        body: payload,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['beneficiary', id] });
      void queryClient.invalidateQueries({ queryKey: ['beneficiaries'] });
      void queryClient.invalidateQueries({ queryKey: ['families'] });
      void queryClient.invalidateQueries({ queryKey: ['phase2-overview-counts'] });
      setArchiveOpen(false);
      setArchiveReason('');
      setAllowHeadless(false);
      setArchiveError(null);
      setFeedback({ tone: 'success', text: 'تمت أرشفة السجل مع حفظ التاريخ الكامل دون حذف.' });
    },
    onError: (err) => {
      const parsed = extractApiError(err, 'تعذّر أرشفة السجل.');
      setArchiveError(parsed.message);
    },
  });

  const scanMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ candidatesFlagged: number }>(`/duplicate-candidates/scan/${id}`, {
        method: 'POST',
      }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['beneficiary', id] });
      void queryClient.invalidateQueries({ queryKey: ['duplicate-candidates'] });
      void queryClient.invalidateQueries({ queryKey: ['phase2-overview-counts'] });
      setFeedback({
        tone: res.candidatesFlagged > 0 ? 'warning' : 'success',
        text:
          res.candidatesFlagged > 0
            ? `اكتمل الفحص وتم رصد ${formatNumberAr(res.candidatesFlagged)} اشتباهًا للمراجعة البشرية.`
            : 'اكتمل الفحص ولم تُرصد حالات اشتباه جديدة.',
      });
    },
    onError: (err) => {
      const parsed = extractApiError(err, 'تعذّر تنفيذ فحص التكرارات.');
      setFeedback({ tone: 'warning', text: parsed.message });
    },
  });

  const handleEditSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!query.data) return;
    setEditError(null);
    setEditFieldErrors({});

    const parsed = UpdateBeneficiarySchema.safeParse({
      version: query.data.version,
      firstName,
      fatherName,
      grandfatherName: emptyToNull(grandfatherName),
      familyName,
      gender,
      dateOfBirth: emptyToNull(dateOfBirth),
      nationalIdType: nationalIdType || null,
      nationalIdRaw: emptyToNull(nationalIdRaw),
      phoneRaw: emptyToNull(phoneRaw),
      alternatePhoneRaw: emptyToNull(alternatePhoneRaw),
      governorate: emptyToNull(governorate),
      district: emptyToNull(district),
      addressLine: emptyToNull(addressLine),
      notes: emptyToNull(notes),
    });

    if (!parsed.success) {
      setEditFieldErrors(extractZodFieldErrors(parsed.error));
      setEditError('يُرجى التحقق من الحقول المطلوبة قبل الحفظ.');
      return;
    }

    updateMutation.mutate(parsed.data);
  };

  const handleArchiveSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!query.data) return;
    setArchiveError(null);

    const parsed = ArchiveRecordSchema.safeParse({
      version: query.data.version,
      reason: archiveReason,
      allowHeadlessFamily: allowHeadless || undefined,
    });

    if (!parsed.success) {
      setArchiveError(parsed.error.issues[0]?.message ?? 'سبب الأرشفة غير صالح.');
      return;
    }

    archiveMutation.mutate(parsed.data);
  };

  if (query.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <div className="space-y-4">
        <Link
          to="/beneficiaries"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
        >
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
          العودة إلى سجل المستفيدين
        </Link>
        <Alert tone="danger">
          {query.error instanceof ApiError ? query.error.detail : 'تعذّر تحميل بيانات المستفيد.'}
        </Alert>
      </div>
    );
  }

  const b = query.data;
  const isArchived = b.status === 'ARCHIVED';

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Link
          to="/beneficiaries"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-primary"
        >
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          العودة إلى سجل المستفيدين
        </Link>
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-semibold text-ink">{b.fullNameRaw}</h1>
              <Badge tone={statusBadgeTone(b.status)} dot>
                {RECORD_STATUS_LABELS_AR[b.status]}
              </Badge>
            </div>
            <p className="text-start text-xs text-ink-muted tabular-nums">
              رقم الملف:{' '}
              <span dir="ltr" className="inline-block font-mono text-ink">
                {b.fileNumber}
              </span>{' '}
              · الإصدار: {formatNumberAr(b.version)} · آخر تحديث: {formatDateTimeAr(b.updatedAt)}
            </p>
          </div>
          {canWrite && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                loading={scanMutation.isPending}
                onClick={() => scanMutation.mutate()}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                فحص التكرارات
              </Button>
              {!isArchived && (
                <>
                  <Button variant="secondary" size="sm" onClick={() => openEditDialog(b)}>
                    <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                    تعديل
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      setArchiveError(null);
                      setArchiveOpen(true);
                    }}
                  >
                    <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                    أرشفة
                  </Button>
                </>
              )}
            </div>
          )}
        </header>
      </div>

      {feedback && <Alert tone={feedback.tone}>{feedback.text}</Alert>}

      {isArchived && (
        <Alert tone="warning" title="سجل مؤرشف (قراءة فقط)">
          تمت أرشفة هذا الملف بتاريخ {formatDateTimeAr(b.archivedAt)}. سبب الأرشفة:{' '}
          <strong>{b.archiveReason ?? '—'}</strong>. لا تُحذف السجلات المؤرشفة للحفاظ على الأثر
          التاريخي.
        </Alert>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>الاسم القانوني ومفاتيح البحث</CardTitle>
          </CardHeader>
          <CardBody className="space-y-3 text-sm">
            <dl className="grid grid-cols-2 gap-3">
              <div>
                <dt className="text-xs text-ink-muted">الاسم الأول</dt>
                <dd className="font-medium text-ink">{b.firstName}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">اسم الأب</dt>
                <dd className="font-medium text-ink">{b.fatherName}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">اسم الجد</dt>
                <dd className="font-medium text-ink">{b.grandfatherName ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">اسم العائلة</dt>
                <dd className="font-medium text-ink">{b.familyName}</dd>
              </div>
            </dl>
            <div className="space-y-2 border-t border-border pt-3 text-xs">
              <div>
                <p className="text-ink-muted">مفتاح البحث العربي المُطبَّع:</p>
                <p className="mt-0.5 rounded bg-surface-subtle px-2 py-1 font-medium text-ink">
                  {b.fullNameNormalized}
                </p>
              </div>
              <div>
                <p className="text-ink-muted">المفتاح الصوتي / الضبابي:</p>
                <p className="mt-0.5 rounded bg-surface-subtle px-2 py-1 text-ink-secondary">
                  {b.fullNameFuzzyKey}
                </p>
              </div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>الهوية والتواصل والموقع</CardTitle>
          </CardHeader>
          <CardBody>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-ink-muted">الجنس</dt>
                <dd className="font-medium text-ink">{GENDER_LABELS_AR[b.gender]}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">تاريخ الميلاد</dt>
                <dd className="font-medium text-ink tabular-nums">
                  {formatIsoDateAr(b.dateOfBirth)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">نوع الوثيقة</dt>
                <dd className="font-medium text-ink">
                  {b.nationalIdType ? NATIONAL_ID_TYPE_LABELS_AR[b.nationalIdType] : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">رقم الوثيقة</dt>
                <dd className="text-start font-mono text-xs font-medium text-ink tabular-nums">
                  {b.nationalIdRaw ? <span dir="ltr">{b.nationalIdRaw}</span> : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">الهاتف الأساسي</dt>
                <dd className="text-start text-sm font-medium text-ink tabular-nums">
                  {b.phoneRaw ? <span dir="ltr">{b.phoneRaw}</span> : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">الهاتف البديل</dt>
                <dd className="text-start text-sm font-medium text-ink tabular-nums">
                  {b.alternatePhoneRaw ? <span dir="ltr">{b.alternatePhoneRaw}</span> : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">المحافظة / المنطقة</dt>
                <dd className="font-medium text-ink">
                  {[b.governorate, b.district].filter(Boolean).join(' — ') || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">العنوان التفصيلي</dt>
                <dd className="font-medium text-ink">{b.addressLine ?? '—'}</dd>
              </div>
            </dl>
            {b.notes && (
              <div className="mt-3 border-t border-border pt-3 text-xs">
                <p className="text-ink-muted">ملاحظات</p>
                <p className="mt-1 leading-relaxed text-ink">{b.notes}</p>
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Membership History */}
      <Card>
        <CardHeader>
          <CardTitle>العضوية الأسرية والتاريخ الكامل</CardTitle>
          {b.currentFamily && (
            <Link
              to={`/families/${b.currentFamily.id}`}
              className="text-xs font-medium text-primary hover:underline"
            >
              فتح ملف الأسرة الحالية
            </Link>
          )}
        </CardHeader>
        <CardBody>
          {b.membershipHistory.length === 0 ? (
            <p className="text-sm text-ink-secondary">لا يوجد سجل عضوية أسرية لهذا المستفيد بعد.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-start text-sm">
                <thead className="border-b border-border bg-surface-subtle text-xs text-ink-secondary">
                  <tr>
                    <th className="px-3 py-2.5 text-start font-semibold">الأسرة</th>
                    <th className="px-3 py-2.5 text-start font-semibold">العلاقة</th>
                    <th className="px-3 py-2.5 text-start font-semibold">الحالة</th>
                    <th className="px-3 py-2.5 text-start font-semibold">تاريخ الانضمام</th>
                    <th className="px-3 py-2.5 text-start font-semibold">تاريخ المغادرة</th>
                    <th className="px-3 py-2.5 text-start font-semibold">السبب</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {b.membershipHistory.map((m) => (
                    <tr key={m.id}>
                      <td className="px-3 py-2.5">
                        <Link
                          to={`/families/${m.familyId}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {m.familyName}
                        </Link>{' '}
                        <span dir="ltr" className="font-mono text-xs text-ink-muted">
                          ({m.familyCode})
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-xs">
                        {RELATIONSHIP_TYPE_LABELS_AR[m.relationshipType]}
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge tone={m.isCurrent ? 'success' : 'neutral'}>
                          {m.isCurrent ? 'حالية' : 'سابقة'}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 text-xs tabular-nums text-ink-secondary">
                        {formatDateTimeAr(m.joinedAt)}
                      </td>
                      <td className="px-3 py-2.5 text-xs tabular-nums text-ink-secondary">
                        {m.leftAt ? formatDateTimeAr(m.leftAt) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-ink-secondary">
                        {m.leaveReason ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {/* Linked Duplicate Candidates */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-warning" aria-hidden="true" />
            <CardTitle>حالات الاشتباه بالتكرار المرتبطة</CardTitle>
          </div>
          <Link
            to={`/duplicates?beneficiaryId=${b.id}`}
            className="text-xs font-medium text-primary hover:underline"
          >
            فتح قائمة المراجعة الكاملة
          </Link>
        </CardHeader>
        <CardBody>
          {b.duplicateCandidates.length === 0 ? (
            <p className="text-sm text-ink-secondary">
              لا توجد حالات اشتباه مسجّلة مرتبطة بهذا المستفيد حاليًا.
            </p>
          ) : (
            <div className="space-y-2.5">
              {b.duplicateCandidates.map((c) => {
                const other = c.beneficiaryAId === b.id ? c.beneficiaryB : c.beneficiaryA;
                return (
                  <div
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-surface-subtle/40 p-3"
                  >
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-ink">
                        <Link to={`/beneficiaries/${other.id}`} className="hover:text-primary">
                          {other.fullNameRaw}
                        </Link>{' '}
                        <span dir="ltr" className="font-mono text-xs text-ink-muted">
                          ({other.fileNumber})
                        </span>
                      </p>
                      <p className="text-xs text-ink-secondary">
                        درجة التطابق:{' '}
                        <strong className="tabular-nums">
                          {formatNumberAr(c.confidenceScore)}/100
                        </strong>{' '}
                        · {c.matchReasons.map((r) => r.labelAr).join('، ')}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={confidenceBadgeTone(c.confidenceLevel)}>
                        {DUPLICATE_CONFIDENCE_LABELS_AR[c.confidenceLevel]}
                      </Badge>
                      <Badge tone={reviewStatusBadgeTone(c.status)}>
                        {DUPLICATE_REVIEW_STATUS_LABELS_AR[c.status]}
                      </Badge>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardBody>
      </Card>

      {/* Edit Dialog */}
      <Dialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="تعديل بيانات المستفيد"
        description={`يتم إرسال رقم الإصدار الحالي (${formatNumberAr(b.version)}) لمنع الكتابة المتزامنة الخاطئة.`}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditOpen(false)}>
              إلغاء
            </Button>
            <Button type="submit" form="edit-beneficiary-form" loading={updateMutation.isPending}>
              حفظ التعديلات
            </Button>
          </>
        }
      >
        <form id="edit-beneficiary-form" onSubmit={handleEditSubmit} className="space-y-4">
          {editError && <Alert tone="danger">{editError}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              htmlFor="edit-ben-first-name"
              label="الاسم الأول"
              required
              error={editFieldErrors['firstName']}
            >
              <Input
                id="edit-ben-first-name"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                required
              />
            </Field>
            <Field
              htmlFor="edit-ben-father-name"
              label="اسم الأب"
              required
              error={editFieldErrors['fatherName']}
            >
              <Input
                id="edit-ben-father-name"
                value={fatherName}
                onChange={(e) => setFatherName(e.target.value)}
                required
              />
            </Field>
            <Field
              htmlFor="edit-ben-grandfather-name"
              label="اسم الجد"
              error={editFieldErrors['grandfatherName']}
            >
              <Input
                id="edit-ben-grandfather-name"
                value={grandfatherName}
                onChange={(e) => setGrandfatherName(e.target.value)}
              />
            </Field>
            <Field
              htmlFor="edit-ben-family-name"
              label="اسم العائلة"
              required
              error={editFieldErrors['familyName']}
            >
              <Input
                id="edit-ben-family-name"
                value={familyName}
                onChange={(e) => setFamilyName(e.target.value)}
                required
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field htmlFor="edit-ben-gender" label="الجنس" error={editFieldErrors['gender']}>
              <Select
                id="edit-ben-gender"
                value={gender}
                onChange={(e) => setGender(e.target.value as Gender)}
              >
                {GENDERS.map((g) => (
                  <option key={g} value={g}>
                    {GENDER_LABELS_AR[g]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              htmlFor="edit-ben-dob"
              label="تاريخ الميلاد"
              error={editFieldErrors['dateOfBirth']}
            >
              <Input
                id="edit-ben-dob"
                type="date"
                dir="ltr"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              htmlFor="edit-ben-id-type"
              label="نوع الوثيقة"
              error={editFieldErrors['nationalIdType']}
            >
              <Select
                id="edit-ben-id-type"
                value={nationalIdType}
                onChange={(e) => setNationalIdType(e.target.value as '' | NationalIdType)}
              >
                <option value="">بدون وثيقة</option>
                {NATIONAL_ID_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {NATIONAL_ID_TYPE_LABELS_AR[t]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              htmlFor="edit-ben-id-raw"
              label="رقم الوثيقة"
              error={editFieldErrors['nationalIdRaw']}
            >
              <Input
                id="edit-ben-id-raw"
                dir="ltr"
                value={nationalIdRaw}
                onChange={(e) => setNationalIdRaw(e.target.value)}
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              htmlFor="edit-ben-phone"
              label="الهاتف الأساسي"
              error={editFieldErrors['phoneRaw']}
            >
              <Input
                id="edit-ben-phone"
                dir="ltr"
                value={phoneRaw}
                onChange={(e) => setPhoneRaw(e.target.value)}
              />
            </Field>
            <Field
              htmlFor="edit-ben-alt-phone"
              label="الهاتف البديل"
              error={editFieldErrors['alternatePhoneRaw']}
            >
              <Input
                id="edit-ben-alt-phone"
                dir="ltr"
                value={alternatePhoneRaw}
                onChange={(e) => setAlternatePhoneRaw(e.target.value)}
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              htmlFor="edit-ben-governorate"
              label="المحافظة"
              error={editFieldErrors['governorate']}
            >
              <Input
                id="edit-ben-governorate"
                value={governorate}
                onChange={(e) => setGovernorate(e.target.value)}
              />
            </Field>
            <Field
              htmlFor="edit-ben-district"
              label="المنطقة / القضاء"
              error={editFieldErrors['district']}
            >
              <Input
                id="edit-ben-district"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
              />
            </Field>
          </div>
          <Field htmlFor="edit-ben-address" label="العنوان" error={editFieldErrors['addressLine']}>
            <Input
              id="edit-ben-address"
              value={addressLine}
              onChange={(e) => setAddressLine(e.target.value)}
            />
          </Field>
          <Field htmlFor="edit-ben-notes" label="ملاحظات" error={editFieldErrors['notes']}>
            <Textarea
              id="edit-ben-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </Field>
        </form>
      </Dialog>

      {/* Archive Dialog */}
      <Dialog
        open={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        title="أرشفة ملف المستفيد"
        description="تُحفظ البيانات وسجل العضوية الأسرية والتدقيق بالكامل دون حذف نهائي."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setArchiveOpen(false)}>
              إلغاء
            </Button>
            <Button
              variant="danger"
              type="submit"
              form="archive-beneficiary-form"
              loading={archiveMutation.isPending}
            >
              تأكيد الأرشفة
            </Button>
          </>
        }
      >
        <form id="archive-beneficiary-form" onSubmit={handleArchiveSubmit} className="space-y-4">
          {archiveError && <Alert tone="danger">{archiveError}</Alert>}
          <Field htmlFor="archive-ben-reason" label="سبب الأرشفة" required>
            <Textarea
              id="archive-ben-reason"
              rows={3}
              value={archiveReason}
              onChange={(e) => setArchiveReason(e.target.value)}
              placeholder="مثال: انتقال المستفيد أو تصحيح سجل مكرر بعد المراجعة…"
              required
            />
          </Field>
          {b.currentFamily?.relationshipType === 'HEAD' && (
            <Checkbox
              label="أؤكد أرشفة رب الأسرة مؤقتًا حتى لو بقيت الأسرة دون ممثل حالي"
              checked={allowHeadless}
              onChange={(e) => setAllowHeadless(e.target.checked)}
            />
          )}
        </form>
      </Dialog>
    </div>
  );
}
