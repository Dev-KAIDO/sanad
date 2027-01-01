import { PERMISSIONS } from '@sanad/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BeneficiariesPage } from './BeneficiariesPage';
import { DuplicateReviewPage } from './DuplicateReviewPage';

const mockPermissions = new Set<string>([
  PERMISSIONS.BENEFICIARIES_READ,
  PERMISSIONS.BENEFICIARIES_WRITE,
  PERMISSIONS.BENEFICIARIES_MERGE_REVIEW,
]);

vi.mock('../features/auth/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'u-1',
      email: 'admin@sanad.local',
      fullName: 'مدير النظام',
      accountType: 'STAFF',
      roles: [{ id: 'r-1', code: 'super_admin', nameAr: 'مدير النظام' }],
      permissions: Array.from(mockPermissions),
      mustChangePassword: false,
    },
    isBootstrapping: false,
    login: vi.fn(),
    logout: vi.fn(),
    hasPermission: (p: string) => mockPermissions.has(p),
  }),
}));

const mockApiRequest = vi.fn();
vi.mock('../lib/api-client', () => ({
  ApiError: class ApiError extends Error {
    constructor(
      public readonly status: number,
      public readonly detail: string,
    ) {
      super(detail);
    }
  },
  apiRequest: (...args: unknown[]) => mockApiRequest(...args),
}));

beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute('open', '');
    };
  }
  if (!HTMLDialogElement.prototype.close) {
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute('open');
    };
  }
});

beforeEach(() => {
  mockApiRequest.mockReset();
  mockPermissions.clear();
  mockPermissions.add(PERMISSIONS.BENEFICIARIES_READ);
  mockPermissions.add(PERMISSIONS.BENEFICIARIES_WRITE);
  mockPermissions.add(PERMISSIONS.BENEFICIARIES_MERGE_REVIEW);
});

function wrap(node: React.ReactNode, initialEntry = '/') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Phase 2 Web UI', () => {
  it('renders beneficiaries list and validates paired national ID fields before POST', async () => {
    mockApiRequest.mockResolvedValue({
      data: [
        {
          id: 'b-1',
          fileNumber: 'BEN-2026-100001',
          fullNameRaw: 'أحمد مصطفى الأحمد',
          gender: 'MALE',
          dateOfBirth: '1988-03-14',
          nationalIdType: 'NATIONAL_ID',
          nationalIdRaw: '1098765432',
          phoneRaw: '+963991112233',
          governorate: 'دمشق',
          district: null,
          status: 'ACTIVE',
          version: 1,
          currentFamily: null,
          createdAt: '2026-12-26T00:00:00.000Z',
          updatedAt: '2026-12-26T00:00:00.000Z',
        },
      ],
      meta: { limit: 15, hasMore: false, nextCursor: null },
    });

    wrap(<BeneficiariesPage />, '/beneficiaries');

    expect(await screen.findByText('أحمد مصطفى الأحمد')).toBeTruthy();
    expect(screen.getByText('BEN-2026-100001')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'تسجيل مستفيد جديد' }));
    fireEvent.change(screen.getByLabelText(/الاسم الأول/), { target: { value: 'طارق' } });
    fireEvent.change(screen.getByLabelText(/اسم الأب/), { target: { value: 'سالم' } });
    fireEvent.change(screen.getByLabelText(/اسم العائلة/), { target: { value: 'الخطيب' } });
    fireEvent.change(screen.getByLabelText(/رقم الوثيقة/), { target: { value: '99887766' } });

    const form = document.getElementById('create-beneficiary-form');
    expect(form).not.toBeNull();
    fireEvent.submit(form!);

    expect(
      await screen.findByText('يجب إدخال نوع الوثيقة ورقمها معًا أو تركهما فارغَين'),
    ).toBeTruthy();
    expect(mockApiRequest).toHaveBeenCalledTimes(1);
  });

  it('displays API error state when loading beneficiaries fails', async () => {
    const { ApiError } = await import('../lib/api-client');
    mockApiRequest.mockRejectedValue(new ApiError(500, 'تعذّر الاتصال بخادم البيانات.'));

    wrap(<BeneficiariesPage />, '/beneficiaries');
    expect(await screen.findByText('تعذّر الاتصال بخادم البيانات.')).toBeTruthy();
  });

  it('displays no-auto-merge guarantee and requires review note when confirming duplicate', async () => {
    mockApiRequest.mockResolvedValue({
      data: [
        {
          id: 'cand-1',
          beneficiaryAId: 'b-1',
          beneficiaryBId: 'b-2',
          beneficiaryA: {
            id: 'b-1',
            fileNumber: 'BEN-2026-100001',
            fullNameRaw: 'ليلى عبدالله الرفاعي',
            dateOfBirth: '1992-07-20',
            nationalIdType: null,
            nationalIdRaw: null,
            phoneRaw: '+963941112233',
            governorate: 'اللاذقية',
            status: 'ACTIVE',
          },
          beneficiaryB: {
            id: 'b-2',
            fileNumber: 'BEN-2026-100002',
            fullNameRaw: 'ليلي عبد الله الرفاعي',
            dateOfBirth: '1992-07-20',
            nationalIdType: null,
            nationalIdRaw: null,
            phoneRaw: '+963941112233',
            governorate: 'اللاذقية',
            status: 'ACTIVE',
          },
          confidenceScore: 76,
          confidenceLevel: 'MEDIUM',
          matchReasons: [
            {
              code: 'SIMILAR_ARABIC_NAME',
              labelAr: 'تشابه الاسم العربي',
              weight: 30,
              detail: '94%',
            },
            { code: 'EXACT_PHONE', labelAr: 'تطابق الهاتف', weight: 28, detail: '963941112233' },
          ],
          status: 'PENDING',
          reviewNote: null,
          reviewedByEmail: null,
          reviewedAt: null,
          detectedAt: '2026-12-26T01:00:00.000Z',
          updatedAt: '2026-12-26T01:00:00.000Z',
          autoActionAllowed: false,
        },
      ],
      meta: { limit: 15, hasMore: false, nextCursor: null },
    });

    wrap(<DuplicateReviewPage />, '/duplicates');

    expect(await screen.findByText(/لا يوجد دمج أو حذف تلقائي/)).toBeTruthy();
    expect(await screen.findByText('ليلى عبدالله الرفاعي')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'مقارنة ومراجعة' }));
    fireEvent.change(screen.getByLabelText(/القرار البشري/), {
      target: { value: 'CONFIRMED_DUPLICATE' },
    });

    const form = document.getElementById('review-duplicate-form');
    expect(form).not.toBeNull();
    fireEvent.submit(form!);

    await waitFor(() => {
      expect(
        screen.getByText('يجب إدخال ملاحظة مراجعة (3 أحرف على الأقل) عند التأكيد أو رفض التطابق'),
      ).toBeTruthy();
    });
    expect(mockApiRequest).toHaveBeenCalledTimes(1);
  });

  it('sends expectedStatus and expectedUpdatedAt and displays 409 conflict message', async () => {
    const { ApiError } = await import('../lib/api-client');
    mockApiRequest
      .mockResolvedValueOnce({
        data: [
          {
            id: 'cand-conflict',
            beneficiaryAId: 'b-1',
            beneficiaryBId: 'b-2',
            beneficiaryA: {
              id: 'b-1',
              fileNumber: 'BEN-2026-100001',
              fullNameRaw: 'سليم حسن',
              dateOfBirth: null,
              nationalIdType: null,
              nationalIdRaw: null,
              phoneRaw: null,
              governorate: null,
              status: 'ACTIVE',
            },
            beneficiaryB: {
              id: 'b-2',
              fileNumber: 'BEN-2026-100002',
              fullNameRaw: 'سليم الحسن',
              dateOfBirth: null,
              nationalIdType: null,
              nationalIdRaw: null,
              phoneRaw: null,
              governorate: null,
              status: 'ACTIVE',
            },
            confidenceScore: 70,
            confidenceLevel: 'MEDIUM',
            matchReasons: [],
            status: 'PENDING',
            reviewNote: null,
            reviewedByEmail: null,
            reviewedAt: null,
            detectedAt: '2026-12-26T01:00:00.000Z',
            updatedAt: '2026-12-26T01:05:00.000Z',
            autoActionAllowed: false,
          },
        ],
        meta: { limit: 15, hasMore: false, nextCursor: null },
      })
      .mockRejectedValueOnce(
        new ApiError(
          409,
          'تمت مراجعة حالة الاشتباه أو تعديلها من قِبَل مراجع آخر؛ يُرجى تحديث القائمة وإعادة المحاولة.',
        ),
      )
      .mockResolvedValue({
        data: [],
        meta: { limit: 15, hasMore: false, nextCursor: null },
      });

    wrap(<DuplicateReviewPage />, '/duplicates');

    fireEvent.click(await screen.findByRole('button', { name: 'مقارنة ومراجعة' }));
    fireEvent.change(screen.getByLabelText(/ملاحظة المراجعة/), {
      target: { value: 'شخصان مختلفان بعد التحقق' },
    });
    fireEvent.submit(document.getElementById('review-duplicate-form')!);

    expect(
      await screen.findByText(/تمت مراجعة حالة الاشتباه أو تعديلها من قِبَل مراجع آخر/),
    ).toBeTruthy();

    expect(mockApiRequest).toHaveBeenCalledWith('/duplicate-candidates/cand-conflict/review', {
      method: 'POST',
      body: {
        decision: 'DISMISSED',
        reviewNote: 'شخصان مختلفان بعد التحقق',
        expectedStatus: 'PENDING',
        expectedUpdatedAt: '2026-12-26T01:05:00.000Z',
      },
    });
  });

  it('hides review submit action when user lacks beneficiaries:merge_review', async () => {
    mockPermissions.delete(PERMISSIONS.BENEFICIARIES_MERGE_REVIEW);
    mockApiRequest.mockResolvedValue({
      data: [
        {
          id: 'cand-2',
          beneficiaryAId: 'b-1',
          beneficiaryBId: 'b-2',
          beneficiaryA: {
            id: 'b-1',
            fileNumber: 'BEN-2026-100001',
            fullNameRaw: 'عمر خالد',
            dateOfBirth: null,
            nationalIdType: null,
            nationalIdRaw: null,
            phoneRaw: null,
            governorate: null,
            status: 'ACTIVE',
          },
          beneficiaryB: {
            id: 'b-2',
            fileNumber: 'BEN-2026-100002',
            fullNameRaw: 'عمر الخالد',
            dateOfBirth: null,
            nationalIdType: null,
            nationalIdRaw: null,
            phoneRaw: null,
            governorate: null,
            status: 'ACTIVE',
          },
          confidenceScore: 45,
          confidenceLevel: 'LOW',
          matchReasons: [],
          status: 'PENDING',
          reviewNote: null,
          reviewedByEmail: null,
          reviewedAt: null,
          detectedAt: '2026-12-26T01:00:00.000Z',
          updatedAt: '2026-12-26T01:00:00.000Z',
          autoActionAllowed: false,
        },
      ],
      meta: { limit: 15, hasMore: false, nextCursor: null },
    });

    wrap(<DuplicateReviewPage />, '/duplicates');

    fireEvent.click(await screen.findByRole('button', { name: 'مقارنة ومراجعة' }));
    expect(await screen.findByText(/beneficiaries:merge_review/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'حفظ قرار المراجعة' })).toBeNull();
  });
});
