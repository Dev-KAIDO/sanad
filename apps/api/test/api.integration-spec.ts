import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { REQUEST_ID_HEADER } from '@sanad/shared';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';

const testDbUrl = process.env['TEST_DATABASE_URL'];
const describeIfDb = testDbUrl ? describe : describe.skip;

describeIfDb('SANAD API integration tests (requires TEST_DATABASE_URL)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env['DATABASE_URL'] = testDbUrl;
    process.env['NODE_ENV'] = 'test';
    process.env['JWT_ACCESS_SECRET'] = 'integration-test-secret-minimum-32-chars-long-0001';
    process.env['COOKIE_SECURE'] = 'false';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('serves public liveness and readiness probes', async () => {
    const live = await request(app.getHttpServer()).get('/api/v1/health/live').expect(200);
    expect(live.body.status).toBe('ok');

    const ready = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);
    expect(ready.body.database).toBe('connected');
  });

  it('denies unauthenticated access to protected endpoints with RFC 9457 ProblemDetails', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/users')
      .set(REQUEST_ID_HEADER, 'integration-req-01')
      .expect(401);

    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.body.status).toBe(401);
    expect(res.body.requestId).toBeDefined();
  });

  it('rejects unknown fields on login endpoint with 400 ProblemDetails', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@sanad.local', password: 'Password1234', extraField: true })
      .expect(400);

    expect(res.body.status).toBe(400);
    expect(res.body.errors).toBeDefined();
  });
});
