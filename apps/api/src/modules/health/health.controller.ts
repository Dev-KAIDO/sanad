import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { HealthResponseDto } from '@sanad/shared';
import { Public } from '../../common/decorators/auth.decorators.js';
import { PrismaService } from '../database/prisma.service.js';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get('live')
  @ApiOperation({ summary: 'Liveness probe (process running)' })
  live(): { status: 'ok'; service: string; timestamp: string } {
    return {
      status: 'ok',
      service: 'sanad-api',
      timestamp: new Date().toISOString(),
    };
  }

  @Public()
  @Get('ready')
  @ApiOperation({
    summary: 'Readiness probe (verifies PostgreSQL connectivity and Arabic pg_trgm behavior)',
  })
  async ready(): Promise<HealthResponseDto> {
    const payload = await this.buildStatusPayload();
    if (payload.status !== 'ok') {
      throw new ServiceUnavailableException(payload);
    }
    return payload;
  }

  @Public()
  @Get()
  @ApiOperation({ summary: 'Service status overview' })
  status(): Promise<HealthResponseDto> {
    return this.buildStatusPayload();
  }

  private async buildStatusPayload(): Promise<HealthResponseDto> {
    const dbOk = await this.prisma.ping();
    if (!dbOk) {
      return {
        status: 'degraded',
        service: 'sanad-api',
        version: '0.1.0',
        timestamp: new Date().toISOString(),
        database: 'unreachable',
        arabicSearch: {
          status: 'unavailable',
          pgTrgmInstalled: false,
          trigramCount: 0,
          similarity: 0,
          datcollate: null,
          datctype: null,
          datlocprovider: null,
          datlocale: null,
          diagnostic: 'Database is unreachable; Arabic pg_trgm probe was skipped.',
        },
      };
    }

    const arabicSearch = await this.prisma.checkArabicTrgmSupport();
    return {
      status: arabicSearch.status === 'ok' ? 'ok' : 'degraded',
      service: 'sanad-api',
      version: '0.1.0',
      timestamp: new Date().toISOString(),
      database: 'connected',
      arabicSearch,
    };
  }
}
