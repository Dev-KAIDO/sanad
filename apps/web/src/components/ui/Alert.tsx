import { AlertCircle, CheckCircle2, Info, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/format';

export type AlertTone = 'info' | 'success' | 'warning' | 'danger';

const STYLES: Record<AlertTone, { container: string; icon: typeof Info }> = {
  info: {
    container: 'bg-info-soft border-info/25 text-info',
    icon: Info,
  },
  success: {
    container: 'bg-success-soft border-success/25 text-success',
    icon: CheckCircle2,
  },
  warning: {
    container: 'bg-warning-soft border-warning/30 text-warning',
    icon: TriangleAlert,
  },
  danger: {
    container: 'bg-danger-soft border-danger/25 text-danger',
    icon: AlertCircle,
  },
};

export interface AlertProps {
  tone?: AlertTone;
  title?: string;
  children: ReactNode;
  className?: string;
}

export function Alert({ tone = 'info', title, children, className }: AlertProps) {
  const { container, icon: Icon } = STYLES[tone];
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      aria-live={tone === 'danger' ? 'assertive' : 'polite'}
      className={cn(
        'flex items-start gap-3 rounded-md border px-4 py-3 text-sm',
        container,
        className,
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-0.5">
        {title && <p className="font-semibold">{title}</p>}
        <div className="text-ink">{children}</div>
      </div>
    </div>
  );
}
