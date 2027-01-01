import {
  DUPLICATE_CONFIDENCE_LABELS_AR,
  DUPLICATE_CONFIDENCE_LEVELS,
  DUPLICATE_REVIEW_STATUSES,
  DUPLICATE_REVIEW_STATUS_LABELS_AR,
  NATIONAL_ID_TYPE_LABELS_AR,
  PERMISSIONS,
  RECORD_STATUS_LABELS_AR,
  ReviewDuplicateCandidateSchema,
  type CursorPaginatedResponse,
  type DuplicateCandidateSummaryDto,
  type DuplicateConfidenceLevel,
  type DuplicateReviewStatus,
  type ReviewDuplicateCandidateInput,
} from '@sanad/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Scale } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Badge,
  Button,
  DataTable,
  Dialog,
  Field,
  Select,
  Textarea,
  type ColumnDef,
} from '../components/ui';
import { useAuth } from '../features/auth/AuthContext';
import { ApiError, apiRequest } from '../lib/api-client';
import { formatDateTimeAr, formatNumberAr } from '../lib/format';
import {
  confidenceBadgeTone,
  extractApiError,
  formatIsoDateAr,
  reviewStatusBadgeTone,
  statusBadgeTone,
} from '../lib/phase2-helpers';

type ReviewDecision = 'CONFIRMED_DUPLICATE' | 'DISMISSED' | 'DEFERRED';

export function DuplicateReviewPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const canReview = hasPermission(PERMISSIONS.BENEFICIARIES_MERGE_REVIEW);

  const beneficiaryFilter = searchParams.get('beneficiaryId') ?? '';
  const [cursorStack, setCursorStack] = useState<(string | undefined)[]>([undefined]);
  const [statusFilter, setStatusFilter] = useState<'' | DuplicateReviewStatus>('PENDING');
  const [confidenceFilter, setConfidenceFilter] = useState<'' | DuplicateConfidenceLevel>('');

  const [selected, setSelected] = useState<DuplicateCandidateSummaryDto | null>(null);
  const [decision, setDecision] = useState<ReviewDecision>('DISMISSED');
  const [reviewNote, setReviewNote] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const currentCursor = cursorStack[cursorStack.length - 1];
  const params = new URLSearchParams({ limit: '15' });
  if (currentCursor) params.set('cursor', currentCursor);
  if (statusFilter) params.set('status', statusFilter);
  if (confidenceFilter) params.set('confidenceLevel', confidenceFilter);
  if (beneficiaryFilter) params.set('beneficiaryId', beneficiaryFilter);

  const query = useQuery({
    queryKey: [
      'duplicate-candidates',
      currentCursor ?? 'first',
      statusFilter,
      confidenceFilter,
      beneficiaryFilter,
    ],
    queryFn: () =>
      apiRequest<CursorPaginatedResponse<DuplicateCandidateSummaryDto>>(
        `/duplicate-candidates?${params.toString()}`,
      ),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ReviewDuplicateCandidateInput }) =>
      apiRequest<DuplicateCandidateSummaryDto>(`/duplicate-candidates/${id}/review`, {
        method: 'POST',
        body: payload,
      }),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ['duplicate-candidates'] });
      void queryClient.invalidateQueries({ queryKey: ['beneficiary'] });
      void queryClient.invalidateQueries({ queryKey: ['phase2-overview-counts'] });
      setSelected(null);
      setReviewNote('');
      setReviewError(null);
      setFeedback(
        `تم حفظ قرار المراجعة البشرية (${DUPLICATE_REVIEW_STATUS_LABELS_AR[updated.status]}) وتوثيقه في سجل التدقيق. لم يتم دمج أو حذف أي مستفيد تلقائيًا.`,
      );
    },
    onError: (err) => {
      setReviewError(extractApiError(err, 'تعذّر حفظ قرار المراجعة.').message);
      if (err instanceof ApiError && err.status === 409) {
        void queryClient.invalidateQueries({ queryKey: ['duplicate-candidates'] });
        void queryClient.invalidateQueries({ queryKey: ['beneficiary'] });
        void queryClient.invalidateQueries({ queryKey: ['phase2-overview-counts'] });
      }
    },
  });

  const handleOpenReview = (row: DuplicateCandidateSummaryDto) => {
    setSelected(row);
    setDecision(row.status === 'PENDING' ? 'DISMISSED' : (row.status as ReviewDecision));
    setReviewNote(row.reviewNote ?? '');
    setReviewError(null);
  };

  const handleSubmitReview = (e: FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setReviewError(null);

    const parsed = ReviewDuplicateCandidateSchema.safeParse({
      decision,
      reviewNote: reviewNote.trim() || undefined,
      expectedStatus: selected.status,
      expectedUpdatedAt: selected.updatedAt,
    });
    if (!parsed.success) {
      setReviewError(parsed.error.issues[0]?.message ?? 'بيانات القرار غير صالحة.');
      return;
    }

    reviewMutation.mutate({ id: selected.id, payload: parsed.data });
  };

  const columns: ColumnDef<DuplicateCandidateSummaryDto>[] = [
    {
      key: 'pair',
      header: 'السجلان المشتبه بتشابههما',
      cell: (row) => (
        <div className="space-y-1 text-xs">
          <p className="font-medium text-ink">
            <Link
              to={`/beneficiaries/${row.beneficiaryA.id}`}
              className="hover:text-primary hover:underline"
            >
              {row.beneficiaryA.fullNameRaw}
            </Link>{' '}
            <span dir="ltr" className="inline-block font-mono text-ink-muted">
              ({row.beneficiaryA.fileNumber})
            </span>
          </p>
          <p className="text-ink-secondary">
            <Link
              to={`/beneficiaries/${row.beneficiaryB.id}`}
              className="hover:text-primary hover:underline"
            >
              {row.beneficiaryB.fullNameRaw}
            </Link>{' '}
            <span dir="ltr" className="inline-block font-mono text-ink-muted">
              ({row.beneficiaryB.fileNumber})
            </span>
          </p>
        </div>
      ),
    },
    {
      key: 'confidence',
      header: 'مؤشر التشابه',
      cell: (row) => (
        <div className="flex flex-col items-start gap-1">
          <Badge tone={confidenceBadgeTone(row.confidenceLevel)}>
            {DUPLICATE_CONFIDENCE_LABELS_AR[row.confidenceLevel]} (
            {formatNumberAr(row.confidenceScore)}%)
          </Badge>
          <span className="text-[11px] text-ink-muted">
            {row.matchReasons.map((r) => r.labelAr).join('، ')}
          </span>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'حالة المراجعة',
      cell: (row) => (
        <Badge tone={reviewStatusBadgeTone(row.status)} dot>
          {DUPLICATE_REVIEW_STATUS_LABELS_AR[row.status]}
        </Badge>
      ),
    },
    {
      key: 'detectedAt',
      header: 'تاريخ الرصد',
      cell: (row) => (
        <span className="text-xs whitespace-nowrap tabular-nums text-ink-secondary">
          {formatDateTimeAr(row.detectedAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'المقارنة',
      align: 'end',
      cell: (row) => (
        <Button variant="secondary" size="sm" onClick={() => handleOpenReview(row)}>
          <Scale className="h-3.5 w-3.5" aria-hidden="true" />
          مقارنة ومراجعة
        </Button>
      ),
    },
  ];

  const pageNumber = cursorStack.length;
  const canGoPrev = cursorStack.length > 1;
  const canGoNext = Boolean(query.data?.meta.hasMore && query.data.meta.nextCursor);

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold text-ink">مراجعة حالات الاشتباه بالتكرار</h1>
        <p className="text-sm text-ink-secondary">
          رصد استشاري قابل للتفسير يعتمد على تطبيع الأسماء العربية والوثائق ومعلومات التواصل.
        </p>
      </header>

      <Alert tone="warning" title="ضمان سلامة البيانات — لا يوجد دمج أو حذف تلقائي">
        <p>
          جميع التطابقات المعروضة هنا هي <strong>مؤشرات اشتباه فقط</strong> وليست تكرارات مؤكدة. لا
          يقوم النظام أبدًا بدمج السجلات أو حذفها أو رفض المستفيدين تلقائيًا. يتطلب أي قرار مراجعة
          بشرية صريحة وتوثيقًا إلزاميًا في سجل التدقيق.
        </p>
      </Alert>

      {feedback && <Alert tone="success">{feedback}</Alert>}

      {beneficiaryFilter && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface-subtle px-3 py-2 text-xs text-ink-secondary">
          <span>
            تصفية الحالات المرتبطة بالمعرّف:{' '}
            <span dir="ltr" className="font-mono text-ink">
              {beneficiaryFilter}
            </span>
          </span>
          <Link to="/duplicates" className="font-medium text-primary hover:underline">
            إلغاء التصفية
          </Link>
        </div>
      )}

      <div className="grid max-w-xl gap-3 sm:grid-cols-2">
        <Select
          aria-label="تصفية حسب حالة المراجعة"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as '' | DuplicateReviewStatus);
            setCursorStack([undefined]);
          }}
        >
          <option value="">كل حالات المراجعة</option>
          {DUPLICATE_REVIEW_STATUSES.map((s) => (
            <option key={s} value={s}>
              {DUPLICATE_REVIEW_STATUS_LABELS_AR[s]}
            </option>
          ))}
        </Select>
        <Select
          aria-label="تصفية حسب مستوى الثقة"
          value={confidenceFilter}
          onChange={(e) => {
            setConfidenceFilter(e.target.value as '' | DuplicateConfidenceLevel);
            setCursorStack([undefined]);
          }}
        >
          <option value="">كل مستويات التشابه</option>
          {DUPLICATE_CONFIDENCE_LEVELS.map((l) => (
            <option key={l} value={l}>
              درجة {DUPLICATE_CONFIDENCE_LABELS_AR[l]}
            </option>
          ))}
        </Select>
      </div>

      {query.isError && (
        <Alert tone="danger">
          {query.error instanceof ApiError
            ? query.error.detail
            : 'تعذّر تحميل حالات الاشتباه بالتكرار.'}
        </Alert>
      )}

      <DataTable
        caption="قائمة حالات الاشتباه بالتكرار"
        columns={columns}
        rows={query.data?.data ?? []}
        rowKey={(row) => row.id}
        loading={query.isLoading}
        emptyTitle="لا توجد حالات اشتباه مطابقة"
        emptyDescription="عند رصد تشابه محتمل بين ملفين سيظهر هنا للمراجعة البشرية."
      />

      {query.data && (
        <nav
          aria-label="التنقل بين صفحات حالات الاشتباه"
          className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs text-ink-secondary"
        >
          <p className="tabular-nums">
            الصفحة <strong className="font-semibold text-ink">{formatNumberAr(pageNumber)}</strong>{' '}
            · عرض{' '}
            <strong className="font-semibold text-ink">
              {formatNumberAr(query.data.data.length)}
            </strong>{' '}
            حالة
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={!canGoPrev}
              onClick={() => setCursorStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev))}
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
            >
              الأقدم
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </nav>
      )}

      {/* Side-by-side comparison & human review dialog */}
      <Dialog
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="مقارنة السجلين وقرار المراجعة البشرية"
        description={
          selected
            ? `مؤشر التشابه: ${formatNumberAr(selected.confidenceScore)}/100 (${DUPLICATE_CONFIDENCE_LABELS_AR[selected.confidenceLevel]}) — هذا المؤشر استشاري فقط ولا يُعد قرارًا نهائيًا.`
            : undefined
        }
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setSelected(null)}>
              إغلاق
            </Button>
            {canReview && (
              <Button type="submit" form="review-duplicate-form" loading={reviewMutation.isPending}>
                حفظ قرار المراجعة
              </Button>
            )}
          </>
        }
      >
        {selected && (
          <div className="space-y-4">
            {/* Side-by-side cards */}
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { label: 'السجل الأول', rec: selected.beneficiaryA },
                { label: 'السجل الثاني', rec: selected.beneficiaryB },
              ].map(({ label, rec }) => (
                <div
                  key={rec.id}
                  className="space-y-2 rounded-md border border-border bg-surface-subtle/40 p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink-secondary">{label}</span>
                    <Badge tone={statusBadgeTone(rec.status)}>
                      {RECORD_STATUS_LABELS_AR[rec.status]}
                    </Badge>
                  </div>
                  <p className="text-sm font-semibold text-ink">
                    <Link to={`/beneficiaries/${rec.id}`} className="hover:text-primary underline">
                      {rec.fullNameRaw}
                    </Link>
                  </p>
                  <dl className="space-y-1 text-ink-secondary">
                    <div className="flex justify-between gap-2">
                      <dt>رقم الملف:</dt>
                      <dd dir="ltr" className="font-mono text-ink">
                        {rec.fileNumber}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt>الوثيقة:</dt>
                      <dd className="text-ink">
                        {rec.nationalIdRaw ? (
                          <span dir="ltr" className="font-mono">
                            {rec.nationalIdRaw}
                          </span>
                        ) : (
                          '—'
                        )}
                        {rec.nationalIdType
                          ? ` (${NATIONAL_ID_TYPE_LABELS_AR[rec.nationalIdType]})`
                          : ''}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt>تاريخ الميلاد:</dt>
                      <dd className="tabular-nums text-ink">{formatIsoDateAr(rec.dateOfBirth)}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt>الهاتف:</dt>
                      <dd dir="ltr" className="tabular-nums text-ink">
                        {rec.phoneRaw ?? '—'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt>المحافظة:</dt>
                      <dd className="text-ink">{rec.governorate ?? '—'}</dd>
                    </div>
                  </dl>
                </div>
              ))}
            </div>

            {/* Explainable Match Reasons */}
            <div className="rounded-md border border-border p-3.5">
              <p className="mb-2 text-xs font-semibold text-ink">أسباب التشابه المرصودة</p>
              <ul className="space-y-1.5 text-xs">
                {selected.matchReasons.map((reason) => (
                  <li
                    key={reason.code}
                    className="flex flex-wrap items-center justify-between gap-2 rounded bg-surface-subtle/60 px-2.5 py-1.5"
                  >
                    <div>
                      <span className="font-medium text-ink">{reason.labelAr}</span>
                      <span className="ms-2 text-ink-secondary">— {reason.detail}</span>
                    </div>
                    <Badge tone="neutral">+{formatNumberAr(reason.weight)}</Badge>
                  </li>
                ))}
              </ul>
            </div>

            {selected.reviewedAt && (
              <p className="text-xs text-ink-muted">
                آخر مراجعة بواسطة{' '}
                <span dir="ltr" className="inline-block font-mono text-ink">
                  {selected.reviewedByEmail ?? '—'}
                </span>{' '}
                بتاريخ {formatDateTimeAr(selected.reviewedAt)} — القرار:{' '}
                <strong>{DUPLICATE_REVIEW_STATUS_LABELS_AR[selected.status]}</strong>
              </p>
            )}

            {canReview ? (
              <form
                id="review-duplicate-form"
                onSubmit={handleSubmitReview}
                className="space-y-3 border-t border-border pt-3"
              >
                {reviewError && <Alert tone="danger">{reviewError}</Alert>}
                <Field htmlFor="dup-decision" label="القرار البشري" required>
                  <Select
                    id="dup-decision"
                    value={decision}
                    onChange={(e) => setDecision(e.target.value as ReviewDecision)}
                  >
                    <option value="CONFIRMED_DUPLICATE">
                      تأكيد التكرار (دون دمج أو حذف تلقائي)
                    </option>
                    <option value="DISMISSED">رفض التطابق (شخصان مختلفان)</option>
                    <option value="DEFERRED">تأجيل المراجعة لمزيد من التحقق</option>
                  </Select>
                </Field>
                <Field
                  htmlFor="dup-review-note"
                  label="ملاحظة المراجعة"
                  required={decision === 'CONFIRMED_DUPLICATE' || decision === 'DISMISSED'}
                  hint={
                    decision === 'DEFERRED'
                      ? 'اختيارية عند التأجيل'
                      : 'إلزامية (3 أحرف على الأقل) لتوثيق أسباب القرار في سجل التدقيق'
                  }
                >
                  <Textarea
                    id="dup-review-note"
                    rows={3}
                    value={reviewNote}
                    onChange={(e) => setReviewNote(e.target.value)}
                    placeholder="اكتب مبرر القرار البشري بوضوح…"
                  />
                </Field>
              </form>
            ) : (
              <Alert tone="info">
                لا تملك صلاحية تسجيل قرار مراجعة (
                <span dir="ltr" className="font-mono">
                  beneficiaries:merge_review
                </span>
                ). يمكنك الاطلاع فقط.
              </Alert>
            )}
          </div>
        )}
      </Dialog>
    </div>
  );
}
