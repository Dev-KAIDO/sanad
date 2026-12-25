import { LoginSchema } from '@sanad/shared';
import { Lock, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { SanadMark } from '../components/layout/AppShell';
import { Alert, Button, Field, Input } from '../components/ui';
import { useAuth } from '../features/auth/AuthContext';
import { ApiError } from '../lib/api-client';

export function LoginPage() {
  const { user, login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  if (user) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    const parsed = LoginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!next[key]) next[key] = issue.message;
      }
      setFieldErrors(next);
      return;
    }

    setSubmitting(true);
    try {
      await login(parsed.data);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail);
      } else {
        setError('تعذّر الاتصال بخادم المصادقة. تأكد من تشغيل الخادم.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-canvas lg:grid-cols-12">
      {/* Form Panel */}
      <main className="flex items-center justify-center px-4 py-10 sm:px-8 lg:col-span-7">
        <div className="w-full max-w-md space-y-8">
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <SanadMark className="h-10 w-10" />
              <div>
                <h1 className="text-xl font-semibold text-ink">سند</h1>
                <p className="text-xs text-ink-muted">منصة إدارة العمل الإنساني الموحدة</p>
              </div>
            </div>
            <div className="pt-2">
              <h2 className="text-2xl font-semibold text-ink">تسجيل الدخول</h2>
              <p className="mt-1 text-sm text-ink-secondary">
                أدخل بيانات حسابك المؤسسي للوصول إلى لوحة الإدارة الأساسية.
              </p>
            </div>
          </div>

          {error && (
            <Alert tone="danger" title="تعذّر تسجيل الدخول">
              {error}
            </Alert>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-5">
            <Field
              htmlFor="login-email"
              label="البريد الإلكتروني"
              required
              error={fieldErrors['email']}
            >
              <Input
                id="login-email"
                name="email"
                type="email"
                dir="ltr"
                autoComplete="email"
                spellCheck={false}
                placeholder="name@organization.org…"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={Boolean(fieldErrors['email'])}
                className="text-start"
              />
            </Field>

            <Field
              htmlFor="login-password"
              label="كلمة المرور"
              required
              error={fieldErrors['password']}
            >
              <Input
                id="login-password"
                name="password"
                type="password"
                dir="ltr"
                autoComplete="current-password"
                placeholder="••••••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={Boolean(fieldErrors['password'])}
                className="text-start"
              />
            </Field>

            <Button type="submit" size="lg" loading={submitting} className="w-full">
              {submitting ? 'جاري التحقق…' : 'دخول إلى المنصة'}
            </Button>
          </form>

          <div className="flex items-center justify-between border-t border-border pt-5 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              جلسة محمية بتشفير Argon2id وملف ارتباط HttpOnly
            </span>
            <Link to="/design-system" className="font-medium text-primary hover:underline">
              معرض نظام التصميم
            </Link>
          </div>
        </div>
      </main>

      {/* Editorial Institutional Side Panel (solid grounded teal, zero decorative gradients) */}
      <aside className="hidden flex-col justify-between border-s border-border bg-primary p-12 text-primary-foreground lg:col-span-5 lg:flex">
        <div className="space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-primary-foreground/25 px-3 py-1 text-xs font-medium">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            المرحلة الأولى: التأسيس الهندسي
          </div>
          <h2 className="text-3xl leading-snug font-semibold">
            بنية موثوقة لإدارة العمل الإنساني بدقة وشفافية.
          </h2>
          <p className="max-w-sm text-sm leading-relaxed text-primary-foreground/85">
            منصة مركزية واحدة تدير الهوية والصلاحيات وسجلات التدقيق وفق أعلى معايير الأمان والأداء،
            ومهيأة للتوسع المستقبلي نحو ملايين السجلات.
          </p>
        </div>

        <dl className="grid grid-cols-2 gap-6 border-t border-primary-foreground/20 pt-6 text-sm">
          <div>
            <dt className="text-primary-foreground/75">معمارية الخادم</dt>
            <dd className="mt-1 font-medium">Modular Monolith · REST v1</dd>
          </div>
          <div>
            <dt className="text-primary-foreground/75">قاعدة البيانات</dt>
            <dd className="mt-1 font-medium">PostgreSQL 18 · UUIDv7</dd>
          </div>
          <div>
            <dt className="text-primary-foreground/75">التحقق والأمان</dt>
            <dd className="mt-1 font-medium">RBAC · عزل كامل للتجار</dd>
          </div>
          <div>
            <dt className="text-primary-foreground/75">لغة الواجهة</dt>
            <dd className="mt-1 font-medium">عربية أولًا · RTL أصلي</dd>
          </div>
        </dl>
      </aside>
    </div>
  );
}
