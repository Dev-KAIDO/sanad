import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import type { ArabicTrgmHealthDto } from '@sanad/shared';
import pg from 'pg';
import { PrismaClient } from '../../generated/prisma/client.js';
import { APP_ENV_TOKEN, type AppEnv } from '../config/config.tokens.js';

export const ARABIC_TRGM_SAMPLE_A = 'عبدالرحمن محمود الزعبي';
export const ARABIC_TRGM_SAMPLE_B = 'عبد الرحمن محمود الزعبي';
export const MIN_ARABIC_TRIGRAM_COUNT = 5;
export const MIN_ARABIC_SIMILARITY = 0.5;

export interface ArabicTrgmMetadataRow {
  datcollate: string | null;
  datctype: string | null;
  datlocprovider: string | null;
  datlocale: string | null;
  has_pg_trgm: boolean;
}

export function evaluateArabicTrgmProbe(
  meta: ArabicTrgmMetadataRow,
  probe: { trigram_count: number; similarity_score: number } | null,
): ArabicTrgmHealthDto {
  const base = {
    datcollate: meta.datcollate,
    datctype: meta.datctype,
    datlocprovider: meta.datlocprovider,
    datlocale: meta.datlocale,
  };

  if (!meta.has_pg_trgm) {
    return {
      status: 'unsupported',
      pgTrgmInstalled: false,
      trigramCount: 0,
      similarity: 0,
      ...base,
      diagnostic:
        'Extension pg_trgm is not installed in this database. Arabic duplicate detection and trigram search require pg_trgm. Apply repository migrations (CREATE EXTENSION IF NOT EXISTS pg_trgm) using the migration owner role; SANAD does not modify databases automatically.',
    };
  }

  const trigramCount = Number(probe?.trigram_count ?? 0);
  const similarity = Number(probe?.similarity_score ?? 0);

  if (trigramCount >= MIN_ARABIC_TRIGRAM_COUNT && similarity >= MIN_ARABIC_SIMILARITY) {
    return {
      status: 'ok',
      pgTrgmInstalled: true,
      trigramCount,
      similarity,
      ...base,
      diagnostic: null,
    };
  }

  return {
    status: 'unsupported',
    pgTrgmInstalled: true,
    trigramCount,
    similarity,
    ...base,
    diagnostic:
      `Arabic pg_trgm probe failed (trigramCount=${trigramCount}, similarity=${similarity}, datctype=${meta.datctype ?? 'unknown'}, datcollate=${meta.datcollate ?? 'unknown'}, datlocprovider=${meta.datlocprovider ?? 'unknown'}, datlocale=${meta.datlocale ?? 'none'}). ` +
      'PostgreSQL must use a UTF-8 libc LC_CTYPE that classifies Arabic letters as alphanumeric ' +
      '(Linux/Docker: en_US.utf8; Windows: "English_United States.utf8"). Plain C locale ignores Arabic characters even with ICU or builtin C.UTF-8. ' +
      'Provision a new database with a supported UTF-8 locale and migrate/restore into it; SANAD will not alter or recreate an existing database automatically.',
  };
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private readonly pool: pg.Pool;
  private readonly nodeEnv: string;

  constructor(@Inject(APP_ENV_TOKEN) env: AppEnv) {
    const pool = new pg.Pool({
      connectionString: env.DATABASE_URL,
      max: env.DB_POOL_MAX,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
    const adapter = new PrismaPg(pool);
    super({ adapter });
    this.pool = pool;
    this.nodeEnv = env.NODE_ENV;
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    if (this.nodeEnv !== 'test') {
      const check = await this.checkArabicTrgmSupport();
      if (check.status === 'ok') {
        this.logger.log(
          `Arabic pg_trgm check passed (datctype=${check.datctype ?? 'unknown'}, trigrams=${check.trigramCount}, similarity=${check.similarity}).`,
        );
      } else {
        this.logger.error(`Arabic pg_trgm check failed: ${check.diagnostic}`);
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    await this.pool.end();
  }

  async ping(): Promise<boolean> {
    try {
      await this.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Validates actual Arabic trigram behavior (never trusts locale strings alone).
   * Read-only: never creates extensions or alters/recreates any database.
   */
  async checkArabicTrgmSupport(): Promise<ArabicTrgmHealthDto> {
    try {
      const metaRows = await this.$queryRaw<ArabicTrgmMetadataRow[]>`
        SELECT
          d.datcollate,
          d.datctype,
          d.datlocprovider::text AS datlocprovider,
          d.datlocale,
          EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm') AS has_pg_trgm
        FROM pg_database d
        WHERE d.datname = current_database()
      `;
      const meta = metaRows[0];
      if (!meta) {
        return {
          status: 'unavailable',
          pgTrgmInstalled: false,
          trigramCount: 0,
          similarity: 0,
          datcollate: null,
          datctype: null,
          datlocprovider: null,
          datlocale: null,
          diagnostic: 'Unable to inspect pg_database metadata for the current database.',
        };
      }

      if (!meta.has_pg_trgm) {
        return evaluateArabicTrgmProbe(meta, null);
      }

      const probeRows = await this.$queryRaw<{ trigram_count: number; similarity_score: number }[]>`
        SELECT
          COALESCE(cardinality(show_trgm(${ARABIC_TRGM_SAMPLE_A}::text)), 0)::int AS trigram_count,
          similarity(${ARABIC_TRGM_SAMPLE_A}::text, ${ARABIC_TRGM_SAMPLE_B}::text)::float8 AS similarity_score
      `;
      return evaluateArabicTrgmProbe(meta, probeRows[0] ?? null);
    } catch (error) {
      return {
        status: 'unavailable',
        pgTrgmInstalled: false,
        trigramCount: 0,
        similarity: 0,
        datcollate: null,
        datctype: null,
        datlocprovider: null,
        datlocale: null,
        diagnostic: `Arabic pg_trgm probe could not execute: ${error instanceof Error ? error.message : 'database error'}`,
      };
    }
  }
}
