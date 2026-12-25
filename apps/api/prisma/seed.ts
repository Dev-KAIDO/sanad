import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import argon2 from 'argon2';
import {
  PERMISSION_CATALOG,
  PasswordPolicySchema,
  SYSTEM_ROLE_BLUEPRINTS,
  SYSTEM_ROLE_CODES,
} from '@sanad/shared';
import { PrismaClient } from '../src/generated/prisma/client.js';

async function main(): Promise<void> {
  const databaseUrl = process.env['DATABASE_URL'];
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to run the seed script.');
  }

  const adminEmail = process.env['BOOTSTRAP_ADMIN_EMAIL']?.trim().toLowerCase();
  const adminPassword = process.env['BOOTSTRAP_ADMIN_PASSWORD'];
  const adminName = process.env['BOOTSTRAP_ADMIN_NAME']?.trim() || 'مدير النظام الرئيسي';

  if (!adminEmail || !adminPassword) {
    throw new Error(
      'BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD must be provided via environment variables.',
    );
  }

  if (adminPassword.startsWith('REPLACE_WITH_')) {
    throw new Error('Refusing to seed with placeholder BOOTSTRAP_ADMIN_PASSWORD.');
  }

  const parsedPassword = PasswordPolicySchema.safeParse(adminPassword);
  if (!parsedPassword.success) {
    throw new Error(
      `BOOTSTRAP_ADMIN_PASSWORD does not satisfy password policy: ${parsedPassword.error.issues[0]?.message ?? 'invalid'}`,
    );
  }

  const adapter = new PrismaPg({ connectionString: databaseUrl });
  const prisma = new PrismaClient({ adapter });

  try {
    await prisma.$transaction(async (tx) => {
      await tx.organizationSettings.upsert({
        where: { singletonKey: 1 },
        update: {},
        create: {
          singletonKey: 1,
          nameAr: 'منظمة سند الإنسانية',
          nameEn: 'SANAD Humanitarian Organization',
          defaultLocale: 'ar',
          timezone: 'UTC',
        },
      });

      const permissionIdByCode = new Map<string, string>();
      for (const perm of PERMISSION_CATALOG) {
        const saved = await tx.permission.upsert({
          where: { code: perm.code },
          update: {
            module: perm.module,
            nameAr: perm.nameAr,
            nameEn: perm.nameEn,
            isReserved: perm.isReserved,
            forbiddenForMerchants: perm.forbiddenForMerchants,
          },
          create: {
            code: perm.code,
            module: perm.module,
            nameAr: perm.nameAr,
            nameEn: perm.nameEn,
            isReserved: perm.isReserved,
            forbiddenForMerchants: perm.forbiddenForMerchants,
          },
          select: { id: true, code: true },
        });
        permissionIdByCode.set(saved.code, saved.id);
      }

      const roleIdByCode = new Map<string, string>();
      for (const roleBlueprint of SYSTEM_ROLE_BLUEPRINTS) {
        const role = await tx.role.upsert({
          where: { code: roleBlueprint.code },
          update: {
            nameAr: roleBlueprint.nameAr,
            nameEn: roleBlueprint.nameEn,
            description: roleBlueprint.description,
            isSystem: true,
          },
          create: {
            code: roleBlueprint.code,
            nameAr: roleBlueprint.nameAr,
            nameEn: roleBlueprint.nameEn,
            description: roleBlueprint.description,
            isSystem: true,
          },
          select: { id: true, code: true },
        });
        roleIdByCode.set(role.code, role.id);

        for (const permCode of roleBlueprint.permissionCodes) {
          const permId = permissionIdByCode.get(permCode);
          if (!permId) {
            throw new Error(`Missing seeded permission ID for code: ${permCode}`);
          }
          await tx.rolePermission.upsert({
            where: { roleId_permissionId: { roleId: role.id, permissionId: permId } },
            update: {},
            create: { roleId: role.id, permissionId: permId },
          });
        }
      }

      const superAdminRoleId = roleIdByCode.get(SYSTEM_ROLE_CODES.SUPER_ADMIN);
      if (!superAdminRoleId) {
        throw new Error('Super admin role missing after seed.');
      }

      const existingAdmin = await tx.user.findUnique({
        where: { email: adminEmail },
        select: { id: true },
      });

      if (!existingAdmin) {
        const passwordHash = await argon2.hash(parsedPassword.data, {
          type: argon2.argon2id,
          memoryCost: 65536,
          timeCost: 3,
          parallelism: 1,
        });

        const adminUser = await tx.user.create({
          data: {
            email: adminEmail,
            fullName: adminName,
            passwordHash,
            accountType: 'STAFF',
            isActive: true,
            mustChangePassword: process.env['NODE_ENV'] === 'production',
          },
          select: { id: true },
        });

        await tx.userRole.create({
          data: {
            userId: adminUser.id,
            roleId: superAdminRoleId,
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: adminUser.id,
            action: 'system.bootstrap_admin_seeded',
            entityType: 'user',
            entityId: adminUser.id,
            metadata: { role: SYSTEM_ROLE_CODES.SUPER_ADMIN },
          },
        });

        console.log(`Seeded bootstrap administrator: ${adminEmail}`);
      } else {
        console.log(`Bootstrap administrator already exists: ${adminEmail}`);
      }
    });

    console.log(
      `Foundation seed complete: ${PERMISSION_CATALOG.length} permissions, ${SYSTEM_ROLE_BLUEPRINTS.length} system roles.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('Seed failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
