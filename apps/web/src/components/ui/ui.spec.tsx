import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Alert, Button, DataTable, Field, Input, Pagination } from './index';

describe('SANAD Design System UI Primitives', () => {
  it('disables Button and renders status spinner when loading', () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        حفظ البيانات
      </Button>,
    );
    const btn = screen.getByRole('button', { name: /حفظ البيانات/ });
    expect(btn).toBeDisabled();
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('associates Field label with Input and surfaces accessible error alerts', () => {
    render(
      <Field htmlFor="email-field" label="البريد الإلكتروني" required error="البريد غير صالح">
        <Input id="email-field" aria-invalid="true" />
      </Field>,
    );
    expect(screen.getByLabelText(/البريد الإلكتروني/)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('البريد غير صالح');
  });

  it('renders DataTable empty state and handles Pagination navigation boundaries', () => {
    const onPageChange = vi.fn();
    render(
      <>
        <DataTable
          caption="جدول تجريبي"
          columns={[
            { key: 'name', header: 'الاسم', cell: (r: { id: string; name: string }) => r.name },
          ]}
          rows={[]}
          rowKey={(r) => r.id}
        />
        <Pagination page={1} totalPages={3} total={30} limit={10} onPageChange={onPageChange} />
      </>,
    );

    expect(screen.getByText('لا توجد سجلات مطابقة')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'الصفحة السابقة' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'الصفحة التالية' }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it('marks danger Alert with assertive role', () => {
    render(
      <Alert tone="danger" title="خطأ">
        فشل الطلب
      </Alert>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('فشل الطلب');
  });
});
