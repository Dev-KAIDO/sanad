import { Check, Copy } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { cn } from '../../lib/format';

export interface TabItem {
  id: string;
  label: string;
  content: ReactNode;
}

export interface TabsProps {
  items: TabItem[];
  activeId: string;
  onChange: (id: string) => void;
  ariaLabel: string;
}

export function Tabs({ items, activeId, onChange, ariaLabel }: TabsProps) {
  const activeItem = items.find((i) => i.id === activeId) ?? items[0];

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="flex gap-1 overflow-x-auto border-b border-border"
      >
        {items.map((item, idx) => {
          const isActive = item.id === activeItem?.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              tabIndex={isActive ? 0 : -1}
              onClick={() => onChange(item.id)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') {
                  const next = items[(idx + 1) % items.length];
                  if (next) onChange(next.id);
                } else if (e.key === 'ArrowRight') {
                  const prev = items[(idx - 1 + items.length) % items.length];
                  if (prev) onChange(prev.id);
                }
              }}
              className={cn(
                'relative cursor-pointer px-4 py-2.5 text-sm font-medium whitespace-nowrap',
                'transition-[color] duration-150',
                isActive ? 'text-primary' : 'text-ink-secondary hover:text-ink',
              )}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-2 bottom-0 h-0.5 rounded-t bg-primary"
                />
              )}
            </button>
          );
        })}
      </div>
      {activeItem && <div role="tabpanel">{activeItem.content}</div>}
    </div>
  );
}

export function CopyableCode({ value, className }: { value: string; className?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard API unavailable in restricted contexts.
    }
  };

  return (
    <span
      dir="ltr"
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded border border-border bg-surface-subtle px-2 py-0.5 font-mono text-xs text-ink',
        className,
      )}
    >
      <span className="truncate">{value}</span>
      <button
        type="button"
        onClick={() => void handleCopy()}
        aria-label={`نسخ ${value}`}
        className="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded text-ink-muted hover:bg-border/60 hover:text-ink"
      >
        {copied ? (
          <Check className="h-3 w-3 text-success" aria-hidden="true" />
        ) : (
          <Copy className="h-3 w-3" aria-hidden="true" />
        )}
      </button>
    </span>
  );
}
