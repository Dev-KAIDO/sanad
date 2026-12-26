import {
  AddFamilyMemberSchema,
  EndFamilyMembershipSchema,
  PERMISSIONS,
  RECORD_STATUS_LABELS_AR,
  RELATIONSHIP_TYPES,
  RELATIONSHIP_TYPE_LABELS_AR,
  UpdateFamilyMembershipSchema,
  UpdateFamilySchema,
  type AddFamilyMemberInput,
  type BeneficiarySummaryDto,
  type CursorPaginatedResponse,
  type EndFamilyMembershipInput,
  type FamilyDetailDto,
  type FamilyMembershipHistoryItemDto,
  type RelationshipType,
  type UpdateFamilyInput,
  type UpdateFamilyMembershipInput,
} from '@sanad/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Edit3, UserMinus, UserPlus } from 'lucide-react';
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
  emptyToNull,
  extractApiError,
  extractZodFieldErrors,
  statusBadgeTone,
} from '../lib/phase2-helpers';

export function FamilyDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const canWrite = hasPermission(PERMISSIONS.BENEFICIARIES_WRITE);

  const [feedback, setFeedback] = useState<string | null>(null);

  // Edit family
  const [editOpen, setEditOpen] = useState(false);
  const [familyName, setFamilyName] = useState('');
  const [governorate, setGovernorate] = useState('');
  const [district, setDistrict] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [primaryPhoneRaw, setPrimaryPhoneRaw] = useState('');
  const [notes, setNotes] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [editFieldErrors, setEditFieldErrors] = useState<Record<string, string>>({});

  // Add / transfer member
  const [addOpen, setAddOpen] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  const [selectedBeneficiaryId, setSelectedBeneficiaryId] = useState('');
  const [relationshipType, setRelationshipType] = useState<RelationshipType>('SON');
  const [transferIfAlreadyMember, setTransferIfAlreadyMember] = useState(false);
  const [transferReason, setTransferReason] = useState('');
  const [replaceExistingHead, setReplaceExistingHead] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  // Edit membership
  const [editingMember, setEditingMember] = useState<FamilyMembershipHistoryItemDto | null>(null);
  const [editRelType, setEditRelType] = useState<RelationshipType>('SON');
  const [editReplaceHead, setEditReplaceHead] = useState(false);
  const [relError, setRelError] = useState<string | null>(null);

  // End membership
  const [endingMember, setEndingMember] = useState<FamilyMembershipHistoryItemDto | null>(null);
  const [endReason, setEndReason] = useState('');
  const [allowHeadless, setAllowHeadless] = useState(false);
  const [endError, setEndError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['family', id],
    queryFn: () => apiRequest<FamilyDetailDto>(`/families/${id}`),
    enabled: Boolean(id),
  });

  const memberPickerQuery = useQuery({
    queryKey: ['beneficiaries', 'member-picker', memberSearch],
    queryFn: () => {
      const p = new URLSearchParams({ limit: '20', status: 'ACTIVE' });
      if (memberSearch.trim()) p.set('search', memberSearch.trim());
      return apiRequest<CursorPaginatedResponse<BeneficiarySummaryDto>>(
        `/beneficiaries?${p.toString()}`,
      );
    },
    enabled: addOpen,
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['family', id] });
    void queryClient.invalidateQueries({ queryKey: ['families'] });
    void queryClient.invalidateQueries({ queryKey: ['beneficiaries'] });
    void queryClient.invalidateQueries({ queryKey: ['beneficiary'] });
  };

  const updateFamilyMutation = useMutation({
    mutationFn: (payload: UpdateFamilyInput) =>
      apiRequest<FamilyDetailDto>(`/families/${id}`, { method: 'PATCH', body: payload }),
    onSuccess: () => {
      invalidateAll();
      setEditOpen(false);
      setFeedback('تم تحديث بيانات الأسرة بنجاح.');
    },
    onError: (err) => {
      const parsed = extractApiError(err, 'تعذّر تحديث بيانات الأسرة.');
      setEditError(parsed.message);
      setEditFieldErrors(parsed.fieldErrors);
    },
  });

  const addMemberMutation = useMutation({
    mutationFn: (payload: AddFamilyMemberInput) =>
      apiRequest<FamilyDetailDto>(`/families/${id}/members`, { method: 'POST', body: payload }),
    onSuccess: () => {
      invalidateAll();
      setAddOpen(false);
      setMemberSearch('');
      setSelectedBeneficiaryId('');
      setRelationshipType('SON');
      setTransferIfAlreadyMember(false);
      setTransferReason('');
      setReplaceExistingHead(false);
      setAddError(null);
      setFeedback('تمت إضافة / نقل الفرد إلى الأسرة مع حفظ التاريخ.');
    },
    onError: (err) => {
      setAddError(extractApiError(err, 'تعذّر إضافة الفرد للأسرة.').message);
    },
  });

  const updateMembershipMutation = useMutation({
    mutationFn: ({
      membershipId,
      payload,
    }: {
      membershipId: string;
      payload: UpdateFamilyMembershipInput;
    }) =>
      apiRequest<FamilyDetailDto>(`/families/${id}/members/${membershipId}`, {
        method: 'PATCH',
        body: payload,
      }),
    onSuccess: () => {
      invalidateAll();
      setEditingMember(null);
      setEditReplaceHead(false);
      setRelError(null);
      setFeedback('تم تحديث العلاقة الأسرية بنجاح.');
    },
    onError: (err) => {
      setRelError(extractApiError(err, 'تعذّر تحديث العلاقة الأسرية.').message);
    },
  });

  const endMembershipMutation = useMutation({
    mutationFn: ({
      membershipId,
      payload,
    }: {
      membershipId: string;
      payload: EndFamilyMembershipInput;
    }) =>
      apiRequest<FamilyDetailDto>(`/families/${id}/members/${membershipId}/end`, {
        method: 'POST',
        body: payload,
      }),
    onSuccess: () => {
      invalidateAll();
      setEndingMember(null);
      setEndReason('');
      setAllowHeadless(false);
      setEndError(null);
      setFeedback('تم إنهاء العضوية مع حفظها في السجل التاريخي.');
    },
    onError: (err) => {
      setEndError(extractApiError(err, 'تعذّر إنهاء العضوية.').message);
    },
  });

  const openEditFamily = (f: FamilyDetailDto) => {
    setFamilyName(f.familyName);
    setGovernorate(f.governorate ?? '');
    setDistrict(f.district ?? '');
    setAddressLine(f.addressLine ?? '');
    setPrimaryPhoneRaw(f.primaryPhoneRaw ?? '');
    setNotes(f.notes ?? '');
    setEditError(null);
    setEditFieldErrors({});
    setEditOpen(true);
  };

  const handleEditFamily = (e: FormEvent) => {
    e.preventDefault();
    if (!query.data) return;
    setEditError(null);
    setEditFieldErrors({});
    const parsed = UpdateFamilySchema.safeParse({
      version: query.data.version,
      familyName,
      governorate: emptyToNull(governorate),
      district: emptyToNull(district),
      addressLine: emptyToNull(addressLine),
      primaryPhoneRaw: emptyToNull(primaryPhoneRaw),
      notes: emptyToNull(notes),
    });
    if (!parsed.success) {
      setEditFieldErrors(extractZodFieldErrors(parsed.error));
      setEditError('يُرجى التحقق من الحقول المطلوبة.');
      return;
    }
    updateFamilyMutation.mutate(parsed.data);
  };

  const handleAddMember = (e: FormEvent) => {
    e.preventDefault();
    setAddError(null);
    const parsed = AddFamilyMemberSchema.safeParse({
      beneficiaryId: selectedBeneficiaryId,
      relationshipType,
      transferIfAlreadyMember,
      transferReason: transferReason.trim() || undefined,
      replaceExistingHead,
    });
    if (!parsed.success) {
      setAddError(parsed.error.issues[0]?.message ?? 'بيانات العضوية غير صالحة.');
      return;
    }
    addMemberMutation.mutate(parsed.data);
  };

  const handleUpdateMembership = (e: FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    setRelError(null);
    const parsed = UpdateFamilyMembershipSchema.safeParse({
      relationshipType: editRelType,
      replaceExistingHead: editReplaceHead,
    });
    if (!parsed.success) {
      setRelError(parsed.error.issues[0]?.message ?? 'تعذّر التحقق من العلاقة.');
      return;
    }
    updateMembershipMutation.mutate({ membershipId: editingMember.id, payload: parsed.data });
  };

  const handleEndMembership = (e: FormEvent) => {
    e.preventDefault();
    if (!endingMember) return;
    setEndError(null);
    const parsed = EndFamilyMembershipSchema.safeParse({
      reason: endReason,
      allowHeadlessFamily: allowHeadless,
    });
    if (!parsed.success) {
      setEndError(parsed.error.issues[0]?.message ?? 'يُرجى إدخال سبب إنهاء العضوية.');
      return;
    }
    endMembershipMutation.mutate({ membershipId: endingMember.id, payload: parsed.data });
  };

  if (query.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-36 w-full" />
        <Skeleton className="h-52 w-full" />
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <div className="space-y-4">
        <Link
          to="/families"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
        >
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
          العودة إلى سجل الأسر
        </Link>
        <Alert tone="danger">
          {query.error instanceof ApiError ? query.error.detail : 'تعذّر تحميل بيانات الأسرة.'}
        </Alert>
      </div>
    );
  }

  const f = query.data;
  const selectedCandidate = memberPickerQuery.data?.data.find(
    (b) => b.id === selectedBeneficiaryId,
  );

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Link
          to="/families"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-primary"
        >
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          العودة إلى سجل الأسر
        </Link>
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-semibold text-ink">{f.familyName}</h1>
              <Badge tone={statusBadgeTone(f.status)} dot>
                {RECORD_STATUS_LABELS_AR[f.status]}
              </Badge>
            </div>
            <p className="text-start text-xs text-ink-muted tabular-nums">
              رمز الأسرة:{' '}
              <span dir="ltr" className="inline-block font-mono text-ink">
                {f.familyCode}
              </span>{' '}
              · الأفراد النشطون: {formatNumberAr(f.activeMemberCount)} · الإصدار:{' '}
              {formatNumberAr(f.version)}
            </p>
          </div>
          {canWrite && (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => openEditFamily(f)}>
                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                تعديل بيانات الأسرة
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  setAddError(null);
                  setAddOpen(true);
                }}
              >
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                إضافة / نقل فرد
              </Button>
            </div>
          )}
        </header>
      </div>

      {feedback && <Alert tone="success">{feedback}</Alert>}

      <Card>
        <CardHeader>
          <CardTitle>بيانات الأسرة والممثل</CardTitle>
        </CardHeader>
        <CardBody>
          <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-xs text-ink-muted">رب الأسرة / الممثل</dt>
              <dd className="mt-0.5 font-medium text-ink">
                {f.headBeneficiary ? (
                  <Link
                    to={`/beneficiaries/${f.headBeneficiary.id}`}
                    className="text-primary hover:underline"
                  >
                    {f.headBeneficiary.fullNameRaw}
                  </Link>
                ) : (
                  <span className="text-warning">غير محدد حاليًا</span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-muted">هاتف الأسرة</dt>
              <dd className="mt-0.5 text-start font-medium text-ink tabular-nums">
                {f.primaryPhoneRaw ? <span dir="ltr">{f.primaryPhoneRaw}</span> : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-muted">المحافظة / المنطقة</dt>
              <dd className="mt-0.5 font-medium text-ink">
                {[f.governorate, f.district].filter(Boolean).join(' — ') || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-muted">العنوان</dt>
              <dd className="mt-0.5 font-medium text-ink">{f.addressLine ?? '—'}</dd>
            </div>
          </dl>
          {f.notes && (
            <p className="mt-3 border-t border-border pt-3 text-xs text-ink-secondary">{f.notes}</p>
          )}
        </CardBody>
      </Card>

      {/* Active Members */}
      <Card>
        <CardHeader>
          <CardTitle>الأعضاء الحاليون ({formatNumberAr(f.activeMembers.length)})</CardTitle>
        </CardHeader>
        <CardBody>
          {f.activeMembers.length === 0 ? (
            <p className="text-sm text-ink-secondary">لا يوجد أعضاء حاليون في هذه الأسرة.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-start text-sm">
                <thead className="border-b border-border bg-surface-subtle text-xs text-ink-secondary">
                  <tr>
                    <th className="px-3 py-2.5 text-start font-semibold">رقم الملف</th>
                    <th className="px-3 py-2.5 text-start font-semibold">الاسم الكامل</th>
                    <th className="px-3 py-2.5 text-start font-semibold">العلاقة</th>
                    <th className="px-3 py-2.5 text-start font-semibold">تاريخ الانضمام</th>
                    {canWrite && <th className="px-3 py-2.5 text-end font-semibold">إجراءات</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {f.activeMembers.map((m) => (
                    <tr key={m.id}>
                      <td className="px-3 py-2.5">
                        <span
                          dir="ltr"
                          className="inline-block font-mono text-xs text-ink-secondary"
                        >
                          {m.beneficiaryFileNumber}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <Link
                          to={`/beneficiaries/${m.beneficiaryId}`}
                          className="font-medium text-ink hover:text-primary hover:underline"
                        >
                          {m.beneficiaryFullNameRaw}
                        </Link>
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge tone={m.relationshipType === 'HEAD' ? 'primary' : 'neutral'}>
                          {RELATIONSHIP_TYPE_LABELS_AR[m.relationshipType]}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 text-xs tabular-nums text-ink-secondary">
                        {formatDateTimeAr(m.joinedAt)}
                      </td>
                      {canWrite && (
                        <td className="px-3 py-2.5 text-end">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setEditingMember(m);
                                setEditRelType(m.relationshipType);
                                setEditReplaceHead(false);
                                setRelError(null);
                              }}
                            >
                              تعديل العلاقة
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setEndingMember(m);
                                setEndReason('');
                                setAllowHeadless(false);
                                setEndError(null);
                              }}
                            >
                              <UserMinus className="h-3.5 w-3.5 text-danger" aria-hidden="true" />
                              إنهاء
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {/* Past Members History */}
      <Card>
        <CardHeader>
          <CardTitle>سجل العضويات السابقة ({formatNumberAr(f.pastMembers.length)})</CardTitle>
        </CardHeader>
        <CardBody>
          {f.pastMembers.length === 0 ? (
            <p className="text-sm text-ink-secondary">لا توجد عضويات سابقة مسجلة لهذه الأسرة.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-start text-sm">
                <thead className="border-b border-border bg-surface-subtle text-xs text-ink-secondary">
                  <tr>
                    <th className="px-3 py-2.5 text-start font-semibold">الفرد</th>
                    <th className="px-3 py-2.5 text-start font-semibold">العلاقة السابقة</th>
                    <th className="px-3 py-2.5 text-start font-semibold">من</th>
                    <th className="px-3 py-2.5 text-start font-semibold">إلى</th>
                    <th className="px-3 py-2.5 text-start font-semibold">السبب</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {f.pastMembers.map((m) => (
                    <tr key={m.id}>
                      <td className="px-3 py-2.5">
                        <Link
                          to={`/beneficiaries/${m.beneficiaryId}`}
                          className="font-medium text-ink hover:text-primary"
                        >
                          {m.beneficiaryFullNameRaw}
                        </Link>
                      </td>
                      <td className="px-3 py-2.5 text-xs">
                        {RELATIONSHIP_TYPE_LABELS_AR[m.relationshipType]}
                      </td>
                      <td className="px-3 py-2.5 text-xs tabular-nums text-ink-secondary">
                        {formatDateTimeAr(m.joinedAt)}
                      </td>
                      <td className="px-3 py-2.5 text-xs tabular-nums text-ink-secondary">
                        {formatDateTimeAr(m.leftAt)}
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

      {/* Edit Family Dialog */}
      <Dialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="تعديل بيانات الأسرة"
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditOpen(false)}>
              إلغاء
            </Button>
            <Button type="submit" form="edit-family-form" loading={updateFamilyMutation.isPending}>
              حفظ التعديلات
            </Button>
          </>
        }
      >
        <form id="edit-family-form" onSubmit={handleEditFamily} className="space-y-4">
          {editError && <Alert tone="danger">{editError}</Alert>}
          <Field
            htmlFor="edit-fam-name"
            label="اسم الأسرة"
            required
            error={editFieldErrors['familyName']}
          >
            <Input
              id="edit-fam-name"
              value={familyName}
              onChange={(e) => setFamilyName(e.target.value)}
              required
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              htmlFor="edit-fam-governorate"
              label="المحافظة"
              error={editFieldErrors['governorate']}
            >
              <Input
                id="edit-fam-governorate"
                value={governorate}
                onChange={(e) => setGovernorate(e.target.value)}
              />
            </Field>
            <Field
              htmlFor="edit-fam-district"
              label="المنطقة / القضاء"
              error={editFieldErrors['district']}
            >
              <Input
                id="edit-fam-district"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
              />
            </Field>
          </div>
          <Field
            htmlFor="edit-fam-phone"
            label="هاتف الأسرة"
            error={editFieldErrors['primaryPhoneRaw']}
          >
            <Input
              id="edit-fam-phone"
              dir="ltr"
              value={primaryPhoneRaw}
              onChange={(e) => setPrimaryPhoneRaw(e.target.value)}
            />
          </Field>
          <Field htmlFor="edit-fam-address" label="العنوان" error={editFieldErrors['addressLine']}>
            <Input
              id="edit-fam-address"
              value={addressLine}
              onChange={(e) => setAddressLine(e.target.value)}
            />
          </Field>
          <Field htmlFor="edit-fam-notes" label="ملاحظات" error={editFieldErrors['notes']}>
            <Textarea
              id="edit-fam-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </Field>
        </form>
      </Dialog>

      {/* Add / Transfer Member Dialog */}
      <Dialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="إضافة أو نقل فرد إلى الأسرة"
        description="لا يمكن للفرد أن ينتمي إلى أسرتين في الوقت نفسه؛ النقل يُنهي العضوية السابقة مع حفظ تاريخها."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAddOpen(false)}>
              إلغاء
            </Button>
            <Button type="submit" form="add-member-form" loading={addMemberMutation.isPending}>
              حفظ العضوية
            </Button>
          </>
        }
      >
        <form id="add-member-form" onSubmit={handleAddMember} className="space-y-4">
          {addError && <Alert tone="danger">{addError}</Alert>}
          <Field htmlFor="add-member-search" label="البحث عن المستفيد">
            <Input
              id="add-member-search"
              type="search"
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
              placeholder="ابحث بالاسم أو رقم الملف…"
            />
          </Field>
          <Field htmlFor="add-member-select" label="المستفيد" required>
            <Select
              id="add-member-select"
              value={selectedBeneficiaryId}
              onChange={(e) => setSelectedBeneficiaryId(e.target.value)}
              required
            >
              <option value="">اختر مستفيدًا…</option>
              {(memberPickerQuery.data?.data ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.fullNameRaw} ({b.fileNumber})
                  {b.currentFamily ? ` — في ${b.currentFamily.familyName}` : ''}
                </option>
              ))}
            </Select>
          </Field>
          <Field htmlFor="add-member-rel" label="نوع العلاقة" required>
            <Select
              id="add-member-rel"
              value={relationshipType}
              onChange={(e) => setRelationshipType(e.target.value as RelationshipType)}
            >
              {RELATIONSHIP_TYPES.map((r) => (
                <option key={r} value={r}>
                  {RELATIONSHIP_TYPE_LABELS_AR[r]}
                </option>
              ))}
            </Select>
          </Field>
          {selectedCandidate?.currentFamily && selectedCandidate.currentFamily.id !== f.id && (
            <div className="space-y-2 rounded-md border border-warning/30 bg-warning-soft p-3">
              <p className="text-xs text-warning">
                هذا المستفيد عضو حالي في أسرة{' '}
                <strong>{selectedCandidate.currentFamily.familyName}</strong>.
              </p>
              <Checkbox
                label="نقل المستفيد من الأسرة السابقة مع حفظ عضويته في التاريخ"
                checked={transferIfAlreadyMember}
                onChange={(e) => setTransferIfAlreadyMember(e.target.checked)}
              />
              {transferIfAlreadyMember && (
                <Field htmlFor="transfer-reason" label="سبب النقل (اختياري)">
                  <Input
                    id="transfer-reason"
                    value={transferReason}
                    onChange={(e) => setTransferReason(e.target.value)}
                    placeholder="مثال: زواج أو إعادة تشكيل الأسرة"
                  />
                </Field>
              )}
            </div>
          )}
          {relationshipType === 'HEAD' && f.headBeneficiary && (
            <Checkbox
              label={`استبدال رب الأسرة الحالي (${f.headBeneficiary.fullNameRaw}) وخفض علاقته إلى مُعال/أخرى`}
              checked={replaceExistingHead}
              onChange={(e) => setReplaceExistingHead(e.target.checked)}
            />
          )}
        </form>
      </Dialog>

      {/* Edit Membership Dialog */}
      <Dialog
        open={Boolean(editingMember)}
        onClose={() => setEditingMember(null)}
        title="تعديل العلاقة الأسرية"
        description={
          editingMember ? `تحديث علاقة ${editingMember.beneficiaryFullNameRaw}` : undefined
        }
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditingMember(null)}>
              إلغاء
            </Button>
            <Button
              type="submit"
              form="edit-membership-form"
              loading={updateMembershipMutation.isPending}
            >
              حفظ
            </Button>
          </>
        }
      >
        <form id="edit-membership-form" onSubmit={handleUpdateMembership} className="space-y-4">
          {relError && <Alert tone="danger">{relError}</Alert>}
          <Field htmlFor="edit-member-rel" label="نوع العلاقة الجديد" required>
            <Select
              id="edit-member-rel"
              value={editRelType}
              onChange={(e) => setEditRelType(e.target.value as RelationshipType)}
            >
              {RELATIONSHIP_TYPES.map((r) => (
                <option key={r} value={r}>
                  {RELATIONSHIP_TYPE_LABELS_AR[r]}
                </option>
              ))}
            </Select>
          </Field>
          {editRelType === 'HEAD' &&
            f.headBeneficiary &&
            editingMember?.beneficiaryId !== f.headBeneficiary.id && (
              <Checkbox
                label={`استبدال رب الأسرة الحالي (${f.headBeneficiary.fullNameRaw})`}
                checked={editReplaceHead}
                onChange={(e) => setEditReplaceHead(e.target.checked)}
              />
            )}
        </form>
      </Dialog>

      {/* End Membership Dialog */}
      <Dialog
        open={Boolean(endingMember)}
        onClose={() => setEndingMember(null)}
        title="إنهاء العضوية الأسرية"
        description={
          endingMember
            ? `سيُنقل سجل ${endingMember.beneficiaryFullNameRaw} إلى سجل العضويات السابقة دون حذف.`
            : undefined
        }
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEndingMember(null)}>
              إلغاء
            </Button>
            <Button
              variant="danger"
              type="submit"
              form="end-membership-form"
              loading={endMembershipMutation.isPending}
            >
              تأكيد الإنهاء
            </Button>
          </>
        }
      >
        <form id="end-membership-form" onSubmit={handleEndMembership} className="space-y-4">
          {endError && <Alert tone="danger">{endError}</Alert>}
          <Field htmlFor="end-member-reason" label="سبب إنهاء العضوية" required>
            <Textarea
              id="end-member-reason"
              rows={3}
              value={endReason}
              onChange={(e) => setEndReason(e.target.value)}
              placeholder="مثال: انفصال أسري أو تصحيح ربط خاطئ…"
              required
            />
          </Field>
          {endingMember?.relationshipType === 'HEAD' && (
            <Checkbox
              label="أؤكد إنهاء عضوية رب الأسرة مؤقتًا حتى لو بقيت الأسرة دون ممثل"
              checked={allowHeadless}
              onChange={(e) => setAllowHeadless(e.target.checked)}
            />
          )}
        </form>
      </Dialog>
    </div>
  );
}
