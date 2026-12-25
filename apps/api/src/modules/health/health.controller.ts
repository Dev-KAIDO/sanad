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
  @ApiOperation({ summary: 'Readiness probe (verifies PostgreSQL connectivity)' })
  async ready(): Promise<HealthResponseDto> {
    const dbOk = await this.prisma.ping();
    const payload: HealthResponseDto = {
      status: dbOk ? 'ok' : 'degraded',
      service: 'sanad-api',
      version: '0.1.0',
      timestamp: new Date().toISOString(),
      database: dbOk ? 'connected' : 'unreachable',
    };
    if (!dbOk) {
      throw new ServiceUnavailableException(payload);
    }
    return payload;
  }

  @Public()
  @Get()
  @ApiOperation({ summary: 'Service status overview' })
  async status(): Promise<HealthResponseDto> {
    const dbOk = await this.prisma.ping();
    return {
      status: dbOk ? 'ok' : 'degraded',
      service: 'sanad-api',
      version: '0.1.0',
      timestamp: new Date().toISOString(),
      database: dbOk ? 'connected' : 'unreachable',
    };
  }
}
