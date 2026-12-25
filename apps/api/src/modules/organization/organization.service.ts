import { Injectable, NotFoundException } from '@nestjs/common';
import type { OrganizationDto, UpdateOrganizationInput } from '@sanad/shared';
import type { AuthenticatedUser, RequestContext } from '../../common/types/auth.types.js';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../database/prisma.service.js';

@Injectable()
export class OrganizationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async get(): Promise<OrganizationDto> {
    const org = await this.prisma.organizationSettings.findUnique({
      where: { singletonKey: 1 },
      select: {
        singletonKey: true,
        nameAr: true,
        nameEn: true,
        defaultLocale: true,
        timezone: true,
        updatedAt: true,
      },
    });
    if (!org) {
      throw new NotFoundException('إعدادات المنظمة غير مهيأة بعد.');
    }
    return {
      singletonKey: org.singletonKey,
      nameAr: org.nameAr,
      nameEn: org.nameEn,
      defaultLocale: org.defaultLocale === 'en' ? 'en' : 'ar',
      timezone: org.timezone,
      updatedAt: org.updatedAt.toISOString(),
    };
  }

  async update(
    input: UpdateOrganizationInput,
    actor: AuthenticatedUser,
    ctx: RequestContext,
  ): Promise<OrganizationDto> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const org = await tx.organizationSettings.update({
        where: { singletonKey: 1 },
        data: {
          ...(input.nameAr !== undefined ? { nameAr: input.nameAr } : {}),
          ...(input.nameEn !== undefined ? { nameEn: input.nameEn } : {}),
          ...(input.defaultLocale !== undefined ? { defaultLocale: input.defaultLocale } : {}),
          ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        },
        select: {
          singletonKey: true,
          nameAr: true,
          nameEn: true,
          defaultLocale: true,
          timezone: true,
          updatedAt: true,
        },
      });

      await this.auditService.log(
        {
          actorUserId: actor.id,
          action: 'organization.updated',
          entityType: 'organization_settings',
          entityId: '1',
          requestId: ctx.requestId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { ...input },
        },
        tx,
      );

      return org;
    });

    return {
      singletonKey: updated.singletonKey,
      nameAr: updated.nameAr,
      nameEn: updated.nameEn,
      defaultLocale: updated.defaultLocale === 'en' ? 'en' : 'ar',
      timezone: updated.timezone,
      updatedAt: updated.updatedAt.toISOString(),
    };
  }
}
