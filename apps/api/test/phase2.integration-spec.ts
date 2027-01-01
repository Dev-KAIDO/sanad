import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PERMISSIONS, SYSTEM_ROLE_CODES } from '@sanad/shared';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/modules/database/prisma.service.js';

const testDbUrl = process.env['TEST_DATABASE_URL'];
const describeIfDb = testDbUrl ? describe : describe.skip;

const ALLOWED_ORIGIN = 'http://localhost:5173';
const ADMIN_EMAIL = process.env['BOOTSTRAP_ADMIN_EMAIL'];
const ADMIN_PASSWORD = process.env['BOOTSTRAP_ADMIN_PASSWORD'];

const STAFF_PASSWORD = 'Phase2Staff!Password99';

describeIfDb('SANAD Phase 2 Live PostgreSQL Integration Tests', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let regStaffToken: string;
  let auditorToken: string;
  let merchantToken: string;

  const uniqueSuffix = Date.now().toString().slice(-6);
  const createdBeneficiaryIds: string[] = [];
  const createdFamilyIds: string[] = [];

  beforeAll(async () => {
    if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
      throw new Error(
        'BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD must be set for integration tests.',
      );
    }

    process.env['DATABASE_URL'] = testDbUrl;
    process.env['NODE_ENV'] = 'test';
    process.env['LOG_LEVEL'] = 'silent';
    process.env['JWT_ACCESS_SECRET'] = 'phase2-integration-secret-minimum-32-chars-0002';
    process.env['CORS_ORIGINS'] = ALLOWED_ORIGIN;
    process.env['COOKIE_SECURE'] = 'false';
    process.env['AUTH_RATE_LIMIT_MAX'] = '100';
    process.env['AUTH_MAX_FAILED_LOGINS'] = '5';
    process.env['AUTH_LOCKOUT_MINUTES'] = '15';

    const { AppModule } = await import('../src/app.module.js');
    const { PrismaService: PrismaSvc } = await import('../src/modules/database/prisma.service.js');

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    await app.init();

    prisma = app.get(PrismaSvc);

    const loginAdmin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD })
      .expect(200);
    adminToken = loginAdmin.body.accessToken;

    const rolesRes = await request(app.getHttpServer())
      .get('/api/v1/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const roles = rolesRes.body as { id: string; code: string }[];
    const roleId = (code: string) => {
      const found = roles.find((r) => r.code === code);
      if (!found) throw new Error(`Missing role ${code}`);
      return found.id;
    };

    const createAndLogin = async (
      email: string,
      accountType: 'STAFF' | 'MERCHANT',
      roleCode: string,
      fullName: string,
    ): Promise<string> => {
      await request(app.getHttpServer())
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          fullName,
          email,
          password: STAFF_PASSWORD,
          accountType,
          roleIds: [roleId(roleCode)],
          mustChangePassword: false,
        })
        .expect(201);

      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: STAFF_PASSWORD })
        .expect(200);
      return res.body.accessToken as string;
    };

    regStaffToken = await createAndLogin(
      `reg-${uniqueSuffix}@sanad.local`,
      'STAFF',
      SYSTEM_ROLE_CODES.REGISTRATION_STAFF,
      'موظف تسجيل تجريبي',
    );
    auditorToken = await createAndLogin(
      `aud-${uniqueSuffix}@sanad.local`,
      'STAFF',
      SYSTEM_ROLE_CODES.AUDITOR,
      'مدقق تجريبي',
    );
    merchantToken = await createAndLogin(
      `mer-${uniqueSuffix}@sanad.local`,
      'MERCHANT',
      SYSTEM_ROLE_CODES.MERCHANT,
      'تاجر تجريبي',
    );
  });

  afterAll(async () => {
    await app?.close();
  });

  it('creates beneficiaries with Arabic normalization, sequence fileNumber, validation, and duplicate national ID conflict', async () => {
    // Reject mismatched nationalIdType/nationalIdRaw (400)
    await request(app.getHttpServer())
      .post('/api/v1/beneficiaries')
      .set('Authorization', `Bearer ${regStaffToken}`)
      .send({
        firstName: 'خالد',
        fatherName: 'سمير',
        familyName: 'الحسن',
        nationalIdRaw: `NID-${uniqueSuffix}`,
      })
      .expect(400);

    // Reject extra unexpected field (z.strictObject -> 400)
    await request(app.getHttpServer())
      .post('/api/v1/beneficiaries')
      .set('Authorization', `Bearer ${regStaffToken}`)
      .send({
        firstName: 'خالد',
        fatherName: 'سمير',
        familyName: 'الحسن',
        unexpected: true,
      })
      .expect(400);

    // Valid creation (preserves verbatim Arabic hamza/alef maqsura)
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/beneficiaries')
      .set('Authorization', `Bearer ${regStaffToken}`)
      .send({
        firstName: 'أحمد',
        fatherName: 'مصطفى',
        grandfatherName: 'إبراهيم',
        familyName: 'الأحمد',
        gender: 'MALE',
        dateOfBirth: '1988-03-14',
        nationalIdType: 'NATIONAL_ID',
        nationalIdRaw: `ID-${uniqueSuffix}-1`,
        phoneRaw: `+963 99 ${uniqueSuffix}01`,
        governorate: 'دمشق',
      })
      .expect(201);

    const b1 = createRes.body.beneficiary;
    createdBeneficiaryIds.push(b1.id);
    expect(b1.fileNumber).toMatch(/^BEN-\d{4}-\d+$/);
    expect(b1.fullNameRaw).toBe('أحمد مصطفى إبراهيم الأحمد');
    expect(b1.fullNameNormalized).toBe('احمد مصطفي ابراهيم الاحمد');
    expect(b1.status).toBe('ACTIVE');
    expect(b1.version).toBe(1);

    // Arabic normalized search finds original hamza/ya name without hamza
    const searchRes = await request(app.getHttpServer())
      .get('/api/v1/beneficiaries')
      .query({ search: 'احمد مصطفي', limit: 20 })
      .set('Authorization', `Bearer ${regStaffToken}`)
      .expect(200);
    expect(searchRes.body.data.some((row: { id: string }) => row.id === b1.id)).toBe(true);

    // Duplicate active national ID returns 409 Conflict
    await request(app.getHttpServer())
      .post('/api/v1/beneficiaries')
      .set('Authorization', `Bearer ${regStaffToken}`)
      .send({
        firstName: 'سامر',
        fatherName: 'علي',
        familyName: 'الزين',
        nationalIdType: 'NATIONAL_ID',
        nationalIdRaw: `id-${uniqueSuffix}-1`, // normalized match
      })
      .expect(409);

    // Verify audit event logged
    const auditEntry = await prisma.auditLog.findFirst({
      where: { entityId: b1.id, action: 'beneficiary.created' },
    });
    expect(auditEntry).not.toBeNull();
  });

  it('enforces optimistic concurrency on simultaneous updates and supports soft archive with history', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/beneficiaries')
      .set('Authorization', `Bearer ${regStaffToken}`)
      .send({
        firstName: 'سارة',
        fatherName: 'محمود',
        familyName: 'النجار',
        gender: 'FEMALE',
        governorate: 'حلب',
      })
      .expect(201);
    const id = res.body.beneficiary.id as string;
    createdBeneficiaryIds.push(id);

    // Two concurrent PATCH requests both sending version: 1 -> exactly one 200 and one 409
    const [r1, r2] = await Promise.all([
      request(app.getHttpServer())
        .patch(`/api/v1/beneficiaries/${id}`)
        .set('Authorization', `Bearer ${regStaffToken}`)
        .send({ version: 1, district: 'الجميلية' }),
      request(app.getHttpServer())
        .patch(`/api/v1/beneficiaries/${id}`)
        .set('Authorization', `Bearer ${regStaffToken}`)
        .send({ version: 1, district: 'العزيزية' }),
    ]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 409]);

    // Soft archive succeeds with version 2, rejects further edit
    const archived = await request(app.getHttpServer())
      .post(`/api/v1/beneficiaries/${id}/archive`)
      .set('Authorization', `Bearer ${regStaffToken}`)
      .send({ version: 2, reason: 'سجل اختباري تمت أرشفته' })
      .expect(200);
    expect(archived.body.status).toBe('ARCHIVED');
    expect(archived.body.archiveReason).toBe('سجل اختباري تمت أرشفته');

    await request(app.getHttpServer())
      .patch(`/api/v1/beneficiaries/${id}`)
      .set('Authorization', `Bearer ${regStaffToken}`)
      .send({ version: 3, notes: 'محاولة تعديل بعد الأرشفة' })
      .expect(400);

    const archiveAudit = await prisma.auditLog.findFirst({
      where: { entityId: id, action: 'beneficiary.archived' },
    });
    expect(archiveAudit).not.toBeNull();
  });

  it('manages families, single-head invariant, transactional rollback, and history-preserving transfer', async () => {
    const createBen = async (firstName: string, familyName: string) => {
      const r = await request(app.getHttpServer())
        .post('/api/v1/beneficiaries')
        .set('Authorization', `Bearer ${regStaffToken}`)
        .send({ firstName, fatherName: 'يوسف', familyName, gender: 'MALE' })
        .expect(201);
      createdBeneficiaryIds.push(r.body.beneficiary.id);
      return r.body.beneficiary.id as string;
    };

    const headA = await createBen('طارق', 'الخطيب');
    const childA = await createBen('رامي', 'الخطيب');
    const headB = await createBen('ماجد', 'الشامي');

    // Create Family A with headA
    const famARes = await request(app.getHttpServer())
      .post('/api/v1/families')
      .set('Authorization', `Bearer ${regStaffToken}`)
      .send({
        familyName: `أسرة الخطيب ${uniqueSuffix}`,
        headBeneficiaryId: headA,
        governorate: 'حمص',
      })
      .expect(201);
    const famA = famARes.body.id as string;
    createdFamilyIds.push(famA);
    expect(famARes.body.familyCode).toMatch(/^FAM-\d{4}-\d+$/);
    expect(famARes.body.activeMemberCount).toBe(1);

    // Add childA as SON
    const afterAdd = await request(app.getHttpServer())
      .post(`/api/v1/families/${famA}/members`)
      .set('Authorization', `Bearer ${regStaffToken}`)
      .send({ beneficiaryId: childA, relationshipType: 'SON' })
      .expect(201);
    expect(afterAdd.body.activeMemberCount).toBe(2);

    // Archiving headA while active members remain is blocked without allowHeadlessFamily
    await request(app.getHttpServer())
      .post(`/api/v1/beneficiaries/${headA}/archive`)
      .set('Authorization', `Bearer ${regStaffToken}`)
      .send({ version: 1, reason: 'اختبار حماية رب الأسرة' })
      .expect(400);

    // Create Family B with headB
    const famBRes = await request(app.getHttpServer())
      .post('/api/v1/families')
      .set('Authorization', `Bearer ${regStaffToken}`)
      .send({
        familyName: `أسرة الشامي ${uniqueSuffix}`,
        headBeneficiaryId: headB,
        governorate: 'حمص',
      })
      .expect(201);
    const famB = famBRes.body.id as string;
    createdFamilyIds.push(famB);

    // Transaction rollback check: transferring childA into Family B as HEAD WITHOUT replaceExistingHead MUST fail (409)
    // and leave childA's active membership in Family A completely intact!
    await request(app.getHttpServer())
      .post(`/api/v1/families/${famB}/members`)
      .set('Authorization', `Bearer ${regStaffToken}`)
      .send({
        beneficiaryId: childA,
        relationshipType: 'HEAD',
        transferIfAlreadyMember: true,
        replaceExistingHead: false,
      })
      .expect(409);

    const famAAfterRollback = await request(app.getHttpServer())
      .get(`/api/v1/families/${famA}`)
      .set('Authorization', `Bearer ${regStaffToken}`)
      .expect(200);
    expect(
      famAAfterRollback.body.activeMembers.some(
        (m: { beneficiaryId: string }) => m.beneficiaryId === childA,
      ),
    ).toBe(true);

    // Valid transfer of childA from Family A to Family B as DEPENDENT preserves history
    await request(app.getHttpServer())
      .post(`/api/v1/families/${famB}/members`)
      .set('Authorization', `Bearer ${regStaffToken}`)
      .send({
        beneficiaryId: childA,
        relationshipType: 'DEPENDENT',
        transferIfAlreadyMember: true,
        transferReason: 'انتقال إلى منزل الأسرة الثانية',
      })
      .expect(201);

    const famAAfterTransfer = await request(app.getHttpServer())
      .get(`/api/v1/families/${famA}`)
      .set('Authorization', `Bearer ${regStaffToken}`)
      .expect(200);
    expect(famAAfterTransfer.body.activeMemberCount).toBe(1);
    expect(
      famAAfterTransfer.body.pastMembers.some(
        (m: { beneficiaryId: string; isCurrent: boolean; leaveReason: string | null }) =>
          m.beneficiaryId === childA &&
          m.isCurrent === false &&
          m.leaveReason === 'انتقال إلى منزل الأسرة الثانية',
      ),
    ).toBe(true);

    const transferAudit = await prisma.auditLog.findFirst({
      where: { entityId: famB, action: 'family.member_transferred' },
    });
    expect(transferAudit).not.toBeNull();
  });

  it('detects explainable duplicate candidates without auto-merging and honors human review decisions', async () => {
    const sharedPhone = `+963 94 ${uniqueSuffix}88`;

    const first = await request(app.getHttpServer())
      .post('/api/v1/beneficiaries')
      .set('Authorization', `Bearer ${regStaffToken}`)
      .send({
        firstName: 'ليلى',
        fatherName: 'عبدالله',
        familyName: 'الرفاعي',
        gender: 'FEMALE',
        dateOfBirth: '1992-07-20',
        phoneRaw: sharedPhone,
        governorate: 'اللاذقية',
      })
      .expect(201);
    const idA = first.body.beneficiary.id as string;
    createdBeneficiaryIds.push(idA);

    // Similar Arabic spelling + same DOB + same normalized phone
    const second = await request(app.getHttpServer())
      .post('/api/v1/beneficiaries')
      .set('Authorization', `Bearer ${regStaffToken}`)
      .send({
        firstName: 'ليلي',
        fatherName: 'عبد الله',
        familyName: 'الرفاعي',
        gender: 'FEMALE',
        dateOfBirth: '1992-07-20',
        phoneRaw: sharedPhone,
        governorate: 'اللاذقية',
      })
      .expect(201);
    const idB = second.body.beneficiary.id as string;
    createdBeneficiaryIds.push(idB);
    expect(second.body.potentialDuplicatesCount).toBeGreaterThanOrEqual(1);

    const listRes = await request(app.getHttpServer())
      .get('/api/v1/duplicate-candidates')
      .query({ beneficiaryId: idB })
      .set('Authorization', `Bearer ${regStaffToken}`)
      .expect(200);

    const candidate = listRes.body.data[0];
    expect(candidate).toBeDefined();
    expect(candidate.beneficiaryAId < candidate.beneficiaryBId).toBe(true);
    expect(candidate.autoActionAllowed).toBe(false);
    expect(candidate.matchReasons.length).toBeGreaterThanOrEqual(2);

    // registration_staff lacks beneficiaries:merge_review -> 403
    await request(app.getHttpServer())
      .post(`/api/v1/duplicate-candidates/${candidate.id}/review`)
      .set('Authorization', `Bearer ${regStaffToken}`)
      .send({ decision: 'DISMISSED', reviewNote: 'لا يملك الصلاحية' })
      .expect(403);

    // Missing note on CONFIRMED_DUPLICATE -> 400
    await request(app.getHttpServer())
      .post(`/api/v1/duplicate-candidates/${candidate.id}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'CONFIRMED_DUPLICATE' })
      .expect(400);

    // Admin confirms duplicate WITH mandatory note — BOTH beneficiaries MUST remain ACTIVE!
    const reviewed = await request(app.getHttpServer())
      .post(`/api/v1/duplicate-candidates/${candidate.id}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        decision: 'CONFIRMED_DUPLICATE',
        reviewNote: 'تم التأكد من كونهما نفس السجل للمتابعة اليدوية دون دمج تلقائي.',
      })
      .expect(200);
    expect(reviewed.body.status).toBe('CONFIRMED_DUPLICATE');
    expect(reviewed.body.autoActionAllowed).toBe(false);

    const checkA = await prisma.beneficiary.findUnique({ where: { id: idA } });
    const checkB = await prisma.beneficiary.findUnique({ where: { id: idB } });
    expect(checkA?.status).toBe('ACTIVE');
    expect(checkB?.status).toBe('ACTIVE');

    // Rescan must NOT overwrite finalized human review decision
    await request(app.getHttpServer())
      .post(`/api/v1/duplicate-candidates/scan/${idB}`)
      .set('Authorization', `Bearer ${regStaffToken}`)
      .expect(200);

    const afterScan = await request(app.getHttpServer())
      .get(`/api/v1/duplicate-candidates/${candidate.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(afterScan.body.status).toBe('CONFIRMED_DUPLICATE');

    const reviewAudit = await prisma.auditLog.findFirst({
      where: { entityId: candidate.id, action: 'duplicate_candidate.reviewed' },
    });
    expect(reviewAudit).not.toBeNull();
  });

  it('prevents concurrent reviewers from silently overwriting PENDING, DEFERRED, or finalized decisions', async () => {
    const sharedPhone = `+963 93 ${uniqueSuffix}55`;
    const first = await request(app.getHttpServer())
      .post('/api/v1/beneficiaries')
      .set('Authorization', `Bearer ${regStaffToken}`)
      .send({
        firstName: 'ندى',
        fatherName: 'كمال',
        familyName: 'العظم',
        gender: 'FEMALE',
        dateOfBirth: '1991-04-12',
        phoneRaw: sharedPhone,
      })
      .expect(201);
    const second = await request(app.getHttpServer())
      .post('/api/v1/beneficiaries')
      .set('Authorization', `Bearer ${regStaffToken}`)
      .send({
        firstName: 'ندى',
        fatherName: 'كمال',
        familyName: 'العظم',
        gender: 'FEMALE',
        dateOfBirth: '1991-04-12',
        phoneRaw: sharedPhone,
      })
      .expect(201);
    createdBeneficiaryIds.push(first.body.beneficiary.id, second.body.beneficiary.id);

    const listRes = await request(app.getHttpServer())
      .get('/api/v1/duplicate-candidates')
      .query({ beneficiaryId: second.body.beneficiary.id })
      .set('Authorization', `Bearer ${regStaffToken}`)
      .expect(200);
    const initial = listRes.body.data[0];
    expect(initial).toBeDefined();
    expect(initial.updatedAt).toBeDefined();

    // 1. Two concurrent reviewers race on PENDING -> exactly one 200 and one 409, one audit row
    const [rConfirm, rDismiss] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/duplicate-candidates/${initial.id}/review`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          decision: 'CONFIRMED_DUPLICATE',
          reviewNote: 'مراجع أول يؤكد التطابق',
          expectedStatus: 'PENDING',
          expectedUpdatedAt: initial.updatedAt,
        }),
      request(app.getHttpServer())
        .post(`/api/v1/duplicate-candidates/${initial.id}/review`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          decision: 'DISMISSED',
          reviewNote: 'مراجع ثانٍ يرفض التطابق',
          expectedStatus: 'PENDING',
          expectedUpdatedAt: initial.updatedAt,
        }),
    ]);

    expect([rConfirm.status, rDismiss.status].sort()).toEqual([200, 409]);
    const winner = rConfirm.status === 200 ? rConfirm.body : rDismiss.body;

    const firstAuditCount = await prisma.auditLog.count({
      where: { entityId: initial.id, action: 'duplicate_candidate.reviewed' },
    });
    expect(firstAuditCount).toBe(1);

    // 2. Omitting expectedStatus on a finalized decision must return 409 Conflict
    await request(app.getHttpServer())
      .post(`/api/v1/duplicate-candidates/${initial.id}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        decision: winner.status === 'CONFIRMED_DUPLICATE' ? 'DISMISSED' : 'CONFIRMED_DUPLICATE',
        reviewNote: 'محاولة تجاوز دون إرسال الحالة المتوقعة',
      })
      .expect(409);

    // 3. Two concurrent explicit overrides of the finalized state -> exactly one 200 and one 409
    const [o1, o2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/duplicate-candidates/${initial.id}/review`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          decision: 'DEFERRED',
          reviewNote: 'تأجيل للمراجعة الإضافية 1',
          expectedStatus: winner.status,
          expectedUpdatedAt: winner.updatedAt,
        }),
      request(app.getHttpServer())
        .post(`/api/v1/duplicate-candidates/${initial.id}/review`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          decision: 'DEFERRED',
          reviewNote: 'تأجيل للمراجعة الإضافية 2',
          expectedStatus: winner.status,
          expectedUpdatedAt: winner.updatedAt,
        }),
    ]);
    expect([o1.status, o2.status].sort()).toEqual([200, 409]);
    const deferredState = o1.status === 200 ? o1.body : o2.body;

    // 4. Two concurrent DEFERRED -> DEFERRED updates with same expectedUpdatedAt -> one 200, one 409
    const [d1, d2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/duplicate-candidates/${initial.id}/review`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          decision: 'DEFERRED',
          reviewNote: 'تحديث ملاحظة التأجيل الأول',
          expectedStatus: 'DEFERRED',
          expectedUpdatedAt: deferredState.updatedAt,
        }),
      request(app.getHttpServer())
        .post(`/api/v1/duplicate-candidates/${initial.id}/review`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          decision: 'DEFERRED',
          reviewNote: 'تحديث ملاحظة التأجيل الثاني',
          expectedStatus: 'DEFERRED',
          expectedUpdatedAt: deferredState.updatedAt,
        }),
    ]);
    expect([d1.status, d2.status].sort()).toEqual([200, 409]);

    const finalAuditCount = await prisma.auditLog.count({
      where: { entityId: initial.id, action: 'duplicate_candidate.reviewed' },
    });
    expect(finalAuditCount).toBe(3);
  });

  it('handles concurrent duplicate scans without P2002 and preserves finalized decisions', async () => {
    const sharedPhone = `+963 96 ${uniqueSuffix}44`;
    const [benA, benB] = await Promise.all([
      prisma.beneficiary.create({
        data: {
          fileNumber: `BEN-CS-${uniqueSuffix}-1`,
          firstName: 'خالد',
          fatherName: 'وليد',
          familyName: 'الحلبي',
          fullNameRaw: 'خالد وليد الحلبي',
          fullNameNormalized: 'خالد وليد الحلبي',
          fullNameFuzzyKey: 'خالد وليد الحلبي',
          gender: 'MALE',
          phoneRaw: sharedPhone,
          phoneNormalized: sharedPhone.replace(/\D+/g, ''),
          status: 'ACTIVE',
          version: 1,
        },
        select: { id: true },
      }),
      prisma.beneficiary.create({
        data: {
          fileNumber: `BEN-CS-${uniqueSuffix}-2`,
          firstName: 'خالد',
          fatherName: 'وليد',
          familyName: 'الحلبي',
          fullNameRaw: 'خالد وليد الحلبي',
          fullNameNormalized: 'خالد وليد الحلبي',
          fullNameFuzzyKey: 'خالد وليد الحلبي',
          gender: 'MALE',
          phoneRaw: sharedPhone,
          phoneNormalized: sharedPhone.replace(/\D+/g, ''),
          status: 'ACTIVE',
          version: 1,
        },
        select: { id: true },
      }),
    ]);
    createdBeneficiaryIds.push(benA.id, benB.id);

    // 5 concurrent scans from both sides of the pair (A and B) must succeed with zero P2002 errors
    const scanResults = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/duplicate-candidates/scan/${benA.id}`)
        .set('Authorization', `Bearer ${regStaffToken}`),
      request(app.getHttpServer())
        .post(`/api/v1/duplicate-candidates/scan/${benB.id}`)
        .set('Authorization', `Bearer ${regStaffToken}`),
      request(app.getHttpServer())
        .post(`/api/v1/duplicate-candidates/scan/${benA.id}`)
        .set('Authorization', `Bearer ${regStaffToken}`),
      request(app.getHttpServer())
        .post(`/api/v1/duplicate-candidates/scan/${benB.id}`)
        .set('Authorization', `Bearer ${regStaffToken}`),
      request(app.getHttpServer())
        .post(`/api/v1/duplicate-candidates/scan/${benA.id}`)
        .set('Authorization', `Bearer ${regStaffToken}`),
    ]);
    for (const res of scanResults) {
      expect(res.status).toBe(200);
    }

    const [pairA, pairB] = benA.id < benB.id ? [benA.id, benB.id] : [benB.id, benA.id];
    const rows = await prisma.duplicateCandidate.findMany({
      where: { beneficiaryAId: pairA, beneficiaryBId: pairB },
    });
    expect(rows).toHaveLength(1);
    const candidate = rows[0]!;

    // Finalize decision as DISMISSED, then re-scan concurrently from both sides
    const dismissed = await request(app.getHttpServer())
      .post(`/api/v1/duplicate-candidates/${candidate.id}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        decision: 'DISMISSED',
        reviewNote: 'تم التحقق أنهما شخصان مختلفان تمامًا',
        expectedStatus: 'PENDING',
        expectedUpdatedAt: candidate.updatedAt.toISOString(),
      })
      .expect(200);

    await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/duplicate-candidates/scan/${benA.id}`)
        .set('Authorization', `Bearer ${regStaffToken}`)
        .expect(200),
      request(app.getHttpServer())
        .post(`/api/v1/duplicate-candidates/scan/${benB.id}`)
        .set('Authorization', `Bearer ${regStaffToken}`)
        .expect(200),
    ]);

    const afterRescan = await prisma.duplicateCandidate.findUnique({
      where: { id: candidate.id },
    });
    expect(afterRescan?.status).toBe('DISMISSED');
    expect(afterRescan?.updatedAt.toISOString()).toBe(dismissed.body.updatedAt);
  });

  it('prioritizes older exact ID, exact phone, and strong name matches ahead of 60 newer weak DOB-only matches', async () => {
    const sharedDob = new Date('1985-05-05T00:00:00.000Z');
    const sharedIdNorm = `PFID${uniqueSuffix}`;
    const sharedPhoneNorm = `96395${uniqueSuffix}77`;
    const oldTimestamp = new Date('2020-01-01T00:00:00.000Z');
    const newerTimestamp = new Date('2026-12-01T00:00:00.000Z');

    const [strongIdMatch, strongPhoneMatch, strongNameMatch] = await Promise.all([
      prisma.beneficiary.create({
        data: {
          fileNumber: `BEN-PF-${uniqueSuffix}-ID`,
          firstName: 'زاهر',
          fatherName: 'برهان',
          familyName: 'النعمان',
          fullNameRaw: 'زاهر برهان النعمان',
          fullNameNormalized: 'زاهر برهان النعمان',
          fullNameFuzzyKey: 'زاهر برهان النعمان',
          gender: 'MALE',
          // Different nationalIdType to satisfy active unique index while testing cross-doc ID match
          nationalIdType: 'PASSPORT',
          nationalIdRaw: sharedIdNorm,
          nationalIdNormalized: sharedIdNorm,
          status: 'ACTIVE',
          version: 1,
          createdAt: oldTimestamp,
        },
        select: { id: true },
      }),
      prisma.beneficiary.create({
        data: {
          fileNumber: `BEN-PF-${uniqueSuffix}-PH`,
          firstName: 'نبيل',
          fatherName: 'سفيان',
          familyName: 'الدباغ',
          fullNameRaw: 'نبيل سفيان الدباغ',
          fullNameNormalized: 'نبيل سفيان الدباغ',
          fullNameFuzzyKey: 'نبيل سفيان الدباغ',
          gender: 'MALE',
          phoneRaw: `+${sharedPhoneNorm}`,
          phoneNormalized: sharedPhoneNorm,
          status: 'ACTIVE',
          version: 1,
          createdAt: oldTimestamp,
        },
        select: { id: true },
      }),
      prisma.beneficiary.create({
        data: {
          fileNumber: `BEN-PF-${uniqueSuffix}-NM`,
          firstName: 'عبد الرحمن',
          fatherName: 'محمود',
          familyName: 'الزعبي',
          fullNameRaw: 'عبد الرحمن محمود الزعبي',
          fullNameNormalized: 'عبد الرحمن محمود الزعبي',
          fullNameFuzzyKey: 'عبد الرحمن محمود الزعبي',
          gender: 'MALE',
          status: 'ACTIVE',
          version: 1,
          createdAt: oldTimestamp,
        },
        select: { id: true },
      }),
    ]);

    // 60 newer weak records sharing only the same dateOfBirth with unrelated names
    const weakRows = Array.from({ length: 60 }, (_, idx) => {
      const code = idx.toString().padStart(2, '0');
      const name = `شخص${code} عشوائي${code} مختلف${code}`;
      return {
        fileNumber: `BEN-PF-${uniqueSuffix}-W${code}`,
        firstName: `شخص${code}`,
        fatherName: `عشوائي${code}`,
        familyName: `مختلف${code}`,
        fullNameRaw: name,
        fullNameNormalized: name,
        fullNameFuzzyKey: name,
        gender: 'MALE' as const,
        dateOfBirth: sharedDob,
        status: 'ACTIVE' as const,
        version: 1,
        createdAt: new Date(newerTimestamp.getTime() + idx * 1000),
      };
    });
    await prisma.beneficiary.createMany({ data: weakRows });

    // Create subject with exact ID, exact phone, near-identical Arabic name, and shared DOB
    const subjectRes = await request(app.getHttpServer())
      .post('/api/v1/beneficiaries')
      .set('Authorization', `Bearer ${regStaffToken}`)
      .send({
        firstName: 'عبدالرحمن',
        fatherName: 'محمود',
        familyName: 'الزعبي',
        gender: 'MALE',
        dateOfBirth: '1985-05-05',
        nationalIdType: 'NATIONAL_ID',
        nationalIdRaw: sharedIdNorm,
        phoneRaw: `+${sharedPhoneNorm}`,
      })
      .expect(201);
    const subjectId = subjectRes.body.beneficiary.id as string;

    const listRes = await request(app.getHttpServer())
      .get('/api/v1/duplicate-candidates')
      .query({ beneficiaryId: subjectId, limit: 50 })
      .set('Authorization', `Bearer ${regStaffToken}`)
      .expect(200);

    const matchedOtherIds = new Set(
      (listRes.body.data as { beneficiaryAId: string; beneficiaryBId: string }[]).map((row) =>
        row.beneficiaryAId === subjectId ? row.beneficiaryBId : row.beneficiaryAId,
      ),
    );

    expect(matchedOtherIds.has(strongIdMatch.id)).toBe(true);
    expect(matchedOtherIds.has(strongPhoneMatch.id)).toBe(true);
    expect(matchedOtherIds.has(strongNameMatch.id)).toBe(true);
  });

  it('enforces RBAC read-only auditor and strict merchant isolation across all Phase 2 endpoints', async () => {
    // Auditor can read, cannot write or review
    await request(app.getHttpServer())
      .get('/api/v1/beneficiaries')
      .set('Authorization', `Bearer ${auditorToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/families')
      .set('Authorization', `Bearer ${auditorToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/duplicate-candidates')
      .set('Authorization', `Bearer ${auditorToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/beneficiaries')
      .set('Authorization', `Bearer ${auditorToken}`)
      .send({ firstName: 'اختبار', fatherName: 'منع', familyName: 'المدقق' })
      .expect(403);

    // Merchant is strictly blocked (403) on EVERY Phase 2 endpoint
    await request(app.getHttpServer())
      .get('/api/v1/beneficiaries/overview-counts')
      .set('Authorization', `Bearer ${merchantToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/beneficiaries')
      .set('Authorization', `Bearer ${merchantToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/families')
      .set('Authorization', `Bearer ${merchantToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/duplicate-candidates')
      .set('Authorization', `Bearer ${merchantToken}`)
      .expect(403);

    // Admin CANNOT grant beneficiaries:* permissions to the merchant role (hard invariant)
    const rolesRes = await request(app.getHttpServer())
      .get('/api/v1/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const merchantRole = (rolesRes.body as { id: string; code: string }[]).find(
      (r) => r.code === SYSTEM_ROLE_CODES.MERCHANT,
    );
    expect(merchantRole).toBeDefined();

    await request(app.getHttpServer())
      .put(`/api/v1/roles/${merchantRole!.id}/permissions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ permissionCodes: [PERMISSIONS.BENEFICIARIES_READ] })
      .expect(400);
  });
});
