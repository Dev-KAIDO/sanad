import type { AuditLogDto, CursorPaginatedResponse } from '@sanad/shared';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Eye, Search } from 'lucide-react';
import { useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  CopyableCode,
  DataTable,
  Dialog,
  Input,
  type ColumnDef,
} from '../components/ui';
import { ApiError, apiRequest } from '../lib/api-client';
import { formatDateTimeAr, formatNumberAr } from '../lib/format';

export function AuditLogsPage() {
  const [cursorStack, setCursorStack] = useState<(string | undefined)[]>([undefined]);
  const [actionFilter, setActionFilter] = useState('');
  const [selectedLog, setSelectedLog] = useState<AuditLogDto | null>(null);

  const currentCursor = cursorStack[cursorStack.length - 1];
  const params = new URLSearchParams({ limit: '15' });
  if (currentCursor) params.set('cursor', currentCursor);
  if (actionFilter.trim()) params.set('action', actionFilter.trim());

  const query = useQuery({
    queryKey: ['audit-logs', 'cursor', currentCursor ?? 'first', actionFilter],
    queryFn: () =>
      apiRequest<CursorPaginatedResponse<AuditLogDto>>(`/audit-logs/cursor?${params.toString()}`),
  });

  const handleFilterChange = (value: string) => {
    setActionFilter(value);
    setCursorStack([undefined]);
  };

  const columns: ColumnDef<AuditLogDto>[] = [
    {
      key: 'createdAt',
      header: 'الوقت',
      cell: (row) => (
        <span className="text-xs whitespace-nowrap text-ink-secondary tabular-nums">
          {formatDateTimeAr(row.createdAt)}
        </span>
      ),
    },
    {
      key: 'action',
      header: 'الحدث',
      cell: (row) => <CopyableCode value={row.action} />,
    },
    {
      key: 'actor',
      header: 'المنفّذ',
      cell: (row) => (
        <span dir="ltr" className="text-xs text-ink">
          {row.actorEmail ?? 'system'}
        </span>
      ),
    },
    {
      key: 'entity',
      header: 'الكيان',
      cell: (row) => (
        <Badge tone="neutral">
          <span dir="ltr" className="font-mono text-[11px]">
            {row.entityType}
          </span>
        </Badge>
      ),
    },
    {
      key: 'details',
      header: 'التفاصيل',
      align: 'end',
      cell: (row) => (
        <Button variant="ghost" size="sm" onClick={() => setSelectedLog(row)}>
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          عرض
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
        <h1 className="text-2xl font-semibold text-ink">سجل التدقيق</h1>
        <p className="text-sm text-ink-secondary">
          سجل محمي على مستوى قاعدة البيانات ضد التعديل أو الحذف مع ترقيم بالمؤشر (Keyset Cursor) دون
          استعلامات عدّ ثقيلة.
        </p>
      </header>

      <div className="relative max-w-sm">
        <Search
          className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
          aria-hidden="true"
        />
        <Input
          type="search"
          aria-label="تصفية ببادئة اسم الحدث"
          placeholder="بادئة الحدث (مثل: auth.login)…"
          value={actionFilter}
          onChange={(e) => handleFilterChange(e.target.value)}
          className="ps-9"
        />
      </div>

      {query.isError && (
        <Alert tone="danger">
          {query.error instanceof ApiError ? query.error.detail : 'تعذّر تحميل سجل التدقيق.'}
        </Alert>
      )}

      <DataTable
        caption="سجل التدقيق الأمني والإداري"
        columns={columns}
        rows={query.data?.data ?? []}
        rowKey={(row) => row.id}
        loading={query.isLoading}
      />

      {query.data && (
        <nav
          aria-label="التنقل بين صفحات سجل التدقيق"
          className="flex flex-wrap items-center justify-between gap-3 pt-3 text-xs text-ink-secondary"
        >
          <p className="tabular-nums">
            الصفحة <strong className="font-semibold text-ink">{formatNumberAr(pageNumber)}</strong>{' '}
            · عرض{' '}
            <strong className="font-semibold text-ink">
              {formatNumberAr(query.data.data.length)}
            </strong>{' '}
            سجل (ترقيم بالمؤشر)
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
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title="تفاصيل حدث التدقيق"
        footer={
          <Button variant="secondary" onClick={() => setSelectedLog(null)}>
            إغلاق
          </Button>
        }
      >
        {selectedLog && (
          <dl className="space-y-3 text-sm">
            <div className="grid grid-cols-3 gap-2">
              <dt className="text-ink-muted">المعرّف</dt>
              <dd className="col-span-2">
                <CopyableCode value={selectedLog.id} />
              </dd>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <dt className="text-ink-muted">الحدث</dt>
              <dd className="col-span-2">
                <CopyableCode value={selectedLog.action} />
              </dd>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <dt className="text-ink-muted">معرّف الطلب</dt>
              <dd className="col-span-2">
                <CopyableCode value={selectedLog.requestId ?? '—'} />
              </dd>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <dt className="text-ink-muted">عنوان IP</dt>
              <dd dir="ltr" className="col-span-2 text-start font-mono text-xs text-ink">
                {selectedLog.ipAddress ?? '—'}
              </dd>
            </div>
            <div className="space-y-1.5 pt-2">
              <dt className="text-ink-muted">البيانات الوصفية المنقّاة (JSON)</dt>
              <dd>
                <pre
                  dir="ltr"
                  className="overflow-x-auto rounded-md border border-border bg-surface-subtle p-3 font-mono text-xs text-ink"
                >
                  {JSON.stringify(selectedLog.metadata ?? {}, null, 2)}
                </pre>
              </dd>
            </div>
          </dl>
        )}
      </Dialog>
    </div>
  );
}
