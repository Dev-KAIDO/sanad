import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { evaluateArabicTrgmProbe, type PrismaService } from '../../database/prisma.service.js';
import { HealthController } from '../health.controller.js';

describe('evaluateArabicTrgmProbe (behavioral Arabic pg_trgm validation)', () => {
  it('returns ok when pg_trgm is installed and Arabic trigrams/similarity pass thresholds', () => {
    const res = evaluateArabicTrgmProbe(
      {
        datcollate: 'en_US.utf8',
        datctype: 'en_US.utf8',
        datlocprovider: 'c',
        datlocale: null,
        has_pg_trgm: true,
      },
      { trigram_count: 23, similarity_score: 0.875 },
    );
    expect(res.status).toBe('ok');
    expect(res.pgTrgmInstalled).toBe(true);
    expect(res.trigramCount).toBe(23);
    expect(res.similarity).toBe(0.875);
    expect(res.diagnostic).toBeNull();
  });

  it('returns unsupported with actionable diagnostic when pg_trgm is missing', () => {
    const res = evaluateArabicTrgmProbe(
      {
        datcollate: 'en_US.utf8',
        datctype: 'en_US.utf8',
        datlocprovider: 'c',
        datlocale: null,
        has_pg_trgm: false,
      },
      null,
    );
    expect(res.status).toBe('unsupported');
    expect(res.pgTrgmInstalled).toBe(false);
    expect(res.diagnostic).toContain('CREATE EXTENSION IF NOT EXISTS pg_trgm');
  });

  it('returns unsupported even when locale string looks UTF-8 if actual Arabic trigrams are empty', () => {
    const res = evaluateArabicTrgmProbe(
      {
        datcollate: 'C',
        datctype: 'C',
        datlocprovider: 'b',
        datlocale: 'C.UTF-8',
        has_pg_trgm: true,
      },
      { trigram_count: 0, similarity_score: 0 },
    );
    expect(res.status).toBe('unsupported');
    expect(res.pgTrgmInstalled).toBe(true);
    expect(res.trigramCount).toBe(0);
    expect(res.diagnostic).toContain('trigramCount=0');
    expect(res.diagnostic).toContain('English_United States.utf8');
    expect(res.diagnostic).toContain('en_US.utf8');
    expect(res.diagnostic).toContain('will not alter or recreate');
  });

  it('returns unsupported when Arabic similarity falls below threshold', () => {
    const res = evaluateArabicTrgmProbe(
      {
        datcollate: 'en_US.utf8',
        datctype: 'en_US.utf8',
        datlocprovider: 'c',
        datlocale: null,
        has_pg_trgm: true,
      },
      { trigram_count: 8, similarity_score: 0.2 },
    );
    expect(res.status).toBe('unsupported');
    expect(res.diagnostic).toContain('similarity=0.2');
  });
});

describe('HealthController readiness probe', () => {
  it('returns 200 payload when database is connected and Arabic pg_trgm check passes', async () => {
    const prismaMock = {
      ping: vi.fn().mockResolvedValue(true),
      checkArabicTrgmSupport: vi.fn().mockResolvedValue({
        status: 'ok',
        pgTrgmInstalled: true,
        trigramCount: 23,
        similarity: 0.875,
        datcollate: 'en_US.utf8',
        datctype: 'en_US.utf8',
        datlocprovider: 'c',
        datlocale: null,
        diagnostic: null,
      }),
    } as unknown as PrismaService;

    const controller = new HealthController(prismaMock);
    const res = await controller.ready();
    expect(res.status).toBe('ok');
    expect(res.database).toBe('connected');
    expect(res.arabicSearch?.status).toBe('ok');
  });

  it('throws 503 ServiceUnavailableException when database is connected but Arabic pg_trgm is unsupported', async () => {
    const prismaMock = {
      ping: vi.fn().mockResolvedValue(true),
      checkArabicTrgmSupport: vi.fn().mockResolvedValue({
        status: 'unsupported',
        pgTrgmInstalled: true,
        trigramCount: 0,
        similarity: 0,
        datcollate: 'C',
        datctype: 'C',
        datlocprovider: 'c',
        datlocale: null,
        diagnostic: 'Unsupported LC_CTYPE for Arabic pg_trgm.',
      }),
    } as unknown as PrismaService;

    const controller = new HealthController(prismaMock);
    await expect(controller.ready()).rejects.toBeInstanceOf(ServiceUnavailableException);

    // Overview endpoint reports degraded status without throwing
    const overview = await controller.status();
    expect(overview.status).toBe('degraded');
    expect(overview.database).toBe('connected');
    expect(overview.arabicSearch?.status).toBe('unsupported');
  });

  it('throws 503 ServiceUnavailableException when database is unreachable', async () => {
    const prismaMock = {
      ping: vi.fn().mockResolvedValue(false),
      checkArabicTrgmSupport: vi.fn(),
    } as unknown as PrismaService;

    const controller = new HealthController(prismaMock);
    await expect(controller.ready()).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(prismaMock.checkArabicTrgmSupport).not.toHaveBeenCalled();
  });
});
