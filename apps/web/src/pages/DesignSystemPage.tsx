import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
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
  DataTable,
  Dialog,
  EmptyState,
  Field,
  Input,
  Pagination,
  Select,
  Skeleton,
  Tabs,
  Textarea,
  type ColumnDef,
} from '../components/ui';
import { useAuth } from '../features/auth/AuthContext';

interface TokenSwatch {
  name: string;
  token: string;
  bgClass: string;
  role: string;
}

const COLOR_SWATCHES: TokenSwatch[] = [
  {
    name: 'Primary',
    token: '--color-primary',
    bgClass: 'bg-primary',
    role: 'الإجراءات الأساسية والتنقل النشط',
  },
  {
    name: 'Primary Soft',
    token: '--color-primary-soft',
    bgClass: 'bg-primary-soft border border-border',
    role: 'خلفية العنصر النشط',
  },
  {
    name: 'Canvas',
    token: '--color-canvas',
    bgClass: 'bg-canvas border border-border',
    role: 'خلفية الصفحات الهادئة',
  },
  {
    name: 'Surface',
    token: '--color-surface',
    bgClass: 'bg-surface border border-border',
    role: 'البطاقات والجداول والنوافذ',
  },
  {
    name: 'Success',
    token: '--color-success',
    bgClass: 'bg-success',
    role: 'حالة نشطة أو اتصال سليم',
  },
  {
    name: 'Warning',
    token: '--color-warning',
    bgClass: 'bg-warning',
    role: 'تنبيه أو عزل حساب تاجر',
  },
  { name: 'Danger', token: '--color-danger', bgClass: 'bg-danger', role: 'خطأ أو إجراء إيقاف' },
  { name: 'Info', token: '--color-info', bgClass: 'bg-info', role: 'إشعار معلوماتي وتصنيف نظام' },
];

interface SampleComponentRow {
  id: string;
  component: string;
  a11y: string;
  status: 'جاهز' | 'مختبر';
}

const COMPONENT_INVENTORY: SampleComponentRow[] = [
  { id: '1', component: 'Button / Spinner', a11y: 'focus-visible + aria-label', status: 'مختبر' },
  {
    id: '2',
    component: 'Field / Input / Select / Textarea',
    a11y: 'htmlFor + aria-invalid + RTL',
    status: 'مختبر',
  },
  {
    id: '3',
    component: 'DataTable / Pagination',
    a11y: 'caption + scope="col" + tabular-nums',
    status: 'مختبر',
  },
  { id: '4', component: 'Dialog', a11y: 'native <dialog> + Escape + focus return', status: 'جاهز' },
  {
    id: '5',
    component: 'Tabs / Alert / Badge',
    a11y: 'role="tablist" + aria-live',
    status: 'جاهز',
  },
];

const INVENTORY_COLUMNS: ColumnDef<SampleComponentRow>[] = [
  {
    key: 'component',
    header: 'المكوّن',
    cell: (row) => <CopyableCode value={row.component} />,
  },
  {
    key: 'a11y',
    header: 'متطلبات إمكانية الوصول',
    cell: (row) => <span className="text-xs text-ink-secondary">{row.a11y}</span>,
  },
  {
    key: 'status',
    header: 'الحالة',
    cell: (row) => (
      <Badge tone="success" dot>
        {row.status}
      </Badge>
    ),
  },
];

export function DesignSystemPage() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('components');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [demoChecked, setDemoChecked] = useState(true);
  const [demoPage, setDemoPage] = useState(1);

  const content = (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge tone="primary">Editorial Civic · Swiss Ledger</Badge>
            <Badge tone="neutral">RTL First</Badge>
          </div>
          <h1 className="text-2xl font-semibold text-ink">نظام التصميم — سند</h1>
          <p className="text-sm text-ink-secondary">
            مرجع حي للألوان والطباعة والمكوّنات القابلة لإعادة الاستخدام المبنية في المرحلة الأولى.
          </p>
        </div>
        {!user && (
          <Link
            to="/login"
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-3.5 text-sm font-medium text-ink hover:bg-surface-subtle"
          >
            العودة إلى تسجيل الدخول
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </Link>
        )}
      </header>

      <Tabs
        ariaLabel="أقسام نظام التصميم"
        activeId={activeTab}
        onChange={setActiveTab}
        items={[
          {
            id: 'components',
            label: 'المكوّنات الأساسية',
            content: (
              <div className="space-y-5">
                <Card>
                  <CardHeader>
                    <CardTitle>الأزرار وحالات التحميل</CardTitle>
                  </CardHeader>
                  <CardBody className="flex flex-wrap items-center gap-3">
                    <Button variant="primary">إجراء رئيسي</Button>
                    <Button variant="secondary">إجراء ثانوي</Button>
                    <Button variant="ghost">إجراء خفيف</Button>
                    <Button variant="danger">إيقاف أو حذف</Button>
                    <Button variant="primary" loading>
                      جاري الحفظ…
                    </Button>
                    <Button variant="secondary" disabled>
                      غير متاح
                    </Button>
                  </CardBody>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>النماذج وحقول الإدخال</CardTitle>
                  </CardHeader>
                  <CardBody className="grid gap-4 md:grid-cols-2">
                    <Field
                      htmlFor="ds-name"
                      label="حقل نصي قياسي"
                      required
                      hint="يحترم ارتفاع السطر المريح للحروف العربية."
                    >
                      <Input id="ds-name" placeholder="أدخل نصًا تجريبيًا…" />
                    </Field>
                    <Field
                      htmlFor="ds-error"
                      label="حقل بحالة خطأ"
                      error="هذا الحقل مطلوب وفق قواعد التحقق."
                    >
                      <Input id="ds-error" aria-invalid="true" defaultValue="قيمة غير صالحة" />
                    </Field>
                    <Field htmlFor="ds-select" label="قائمة اختيار">
                      <Select id="ds-select" defaultValue="ar">
                        <option value="ar">العربية (RTL)</option>
                        <option value="en">English (LTR)</option>
                      </Select>
                    </Field>
                    <Field htmlFor="ds-area" label="ملاحظات">
                      <Textarea id="ds-area" placeholder="نص متعدد الأسطر…" />
                    </Field>
                    <div className="md:col-span-2">
                      <Checkbox
                        id="ds-check"
                        label="تفعيل ضوابط إمكانية الوصول واللوحة الكاملة"
                        description="منطقة نقر موحّدة تشمل العنوان والوصف دون مساحات ميتة."
                        checked={demoChecked}
                        onChange={(e) => setDemoChecked(e.target.checked)}
                      />
                    </div>
                  </CardBody>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>الشارات والتنبيهات والنوافذ الحوارية</CardTitle>
                    <Button variant="secondary" size="sm" onClick={() => setDialogOpen(true)}>
                      معاينة نافذة حوارية
                    </Button>
                  </CardHeader>
                  <CardBody className="space-y-4">
                    <div className="flex flex-wrap gap-2">
                      <Badge tone="neutral">محايد</Badge>
                      <Badge tone="primary" dot>
                        رئيسي
                      </Badge>
                      <Badge tone="success" dot>
                        متصل
                      </Badge>
                      <Badge tone="warning" dot>
                        تنبيه
                      </Badge>
                      <Badge tone="danger" dot>
                        موقوف
                      </Badge>
                      <Badge tone="info">معلومة</Badge>
                    </div>
                    <div className="grid gap-3 md:grid-cols-2">
                      <Alert tone="info" title="إشعار معلوماتي">
                        رسالة هادئة دون تشتيت بصري.
                      </Alert>
                      <Alert tone="success" title="تمت العملية">
                        حُفظ التغيير مع توثيقه في سجل التدقيق.
                      </Alert>
                      <Alert tone="warning" title="عزل الصلاحيات">
                        حسابات التجار لا تصل لسجلات المستفيدين.
                      </Alert>
                      <Alert tone="danger" title="خطأ في التحقق">
                        تأكد من الحقول المطلوبة ثم أعد المحاولة.
                      </Alert>
                    </div>
                  </CardBody>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>الجداول وحالات الانتظار والفراغ</CardTitle>
                  </CardHeader>
                  <CardBody className="space-y-4">
                    <DataTable
                      caption="جرد مكوّنات نظام التصميم"
                      columns={INVENTORY_COLUMNS}
                      rows={COMPONENT_INVENTORY}
                      rowKey={(row) => row.id}
                    />
                    <Pagination
                      page={demoPage}
                      totalPages={3}
                      total={15}
                      limit={5}
                      onPageChange={setDemoPage}
                    />
                    <div className="grid gap-4 pt-2 md:grid-cols-2">
                      <div className="rounded-md border border-border p-4 space-y-2.5">
                        <p className="text-xs font-medium text-ink-muted">Skeleton (Loading)</p>
                        <Skeleton className="h-4 w-2/3" />
                        <Skeleton className="h-4 w-full" />
                        <Skeleton className="h-4 w-1/2" />
                      </div>
                      <div className="rounded-md border border-border">
                        <EmptyState
                          title="لا توجد نتائج مطابقة"
                          description="تظهر هذه الحالة بوضوح عند فراغ القوائم بدل ترك الشاشة خالية."
                        />
                      </div>
                    </div>
                  </CardBody>
                </Card>
              </div>
            ),
          },
          {
            id: 'tokens',
            label: 'الألوان والطباعة',
            content: (
              <div className="space-y-5">
                <Card>
                  <CardHeader>
                    <CardTitle>لوحة الألوان الدلالية (OKLCH)</CardTitle>
                  </CardHeader>
                  <CardBody className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {COLOR_SWATCHES.map((swatch) => (
                      <div
                        key={swatch.token}
                        className="overflow-hidden rounded-md border border-border"
                      >
                        <div className={`h-16 ${swatch.bgClass}`} />
                        <div className="space-y-1 p-3">
                          <p className="text-sm font-semibold text-ink">{swatch.name}</p>
                          <p dir="ltr" className="text-start font-mono text-[11px] text-ink-muted">
                            {swatch.token}
                          </p>
                          <p className="text-xs text-ink-secondary">{swatch.role}</p>
                        </div>
                      </div>
                    ))}
                  </CardBody>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>سلم الطباعة (IBM Plex Sans Arabic — مستضاف محليًا)</CardTitle>
                  </CardHeader>
                  <CardBody className="space-y-4">
                    <div className="border-b border-border pb-3">
                      <p className="text-xs text-ink-muted">Heading 1 · 24px / 600</p>
                      <p className="text-2xl font-semibold text-ink">
                        منصة سند لإدارة العمل الإنساني
                      </p>
                    </div>
                    <div className="border-b border-border pb-3">
                      <p className="text-xs text-ink-muted">Heading 2 · 18px / 600</p>
                      <p className="text-lg font-semibold text-ink">
                        حوكمة البيانات والتحكم في الصلاحيات
                      </p>
                    </div>
                    <div className="border-b border-border pb-3">
                      <p className="text-xs text-ink-muted">Body · 14px / 400 · line-height 1.65</p>
                      <p className="max-w-2xl text-sm text-ink-secondary">
                        صُممت الطباعة العربية بارتفاع سطر مريح ومسافات متوازنة تضمن سهولة قراءة
                        البيانات والسجلات أثناء العمل الميداني والإداري الطويل دون إرهاق بصري.
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-ink-muted">Tabular Numerals & Monospace LTR</p>
                      <div className="mt-1 flex flex-wrap items-center gap-4">
                        <span className="text-lg font-semibold tabular-nums text-ink">
                          1,248,930.00
                        </span>
                        <CopyableCode value="users:read · /api/v1/health/ready" />
                      </div>
                    </div>
                  </CardBody>
                </Card>
              </div>
            ),
          },
        ]}
      />

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="معاينة نافذة حوارية متاحة"
        description="تستخدم عنصر dialog الأصلي لدعم Escape وإدارة التركيز وطبقة الخلفية."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialogOpen(false)}>
              إغلاق
            </Button>
            <Button onClick={() => setDialogOpen(false)}>موافق</Button>
          </>
        }
      >
        <p className="text-sm text-ink-secondary">
          هذا مثال حي لمكوّن النافذة الحوارية ضمن نظام تصميم سند، مع دعم التمرير الداخلي ومنع تمرير
          الخلفية وتباين لوني متوافق مع WCAG AA.
        </p>
      </Dialog>
    </div>
  );

  if (!user) {
    return (
      <div className="min-h-screen bg-canvas px-4 py-8 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-6xl">{content}</div>
      </div>
    );
  }

  return content;
}
