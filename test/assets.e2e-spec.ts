import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import {
  DATABASE,
  MIGRATION_CONFIG,
  PG_POOL,
} from '../src/db/database.module.js';
import * as schema from '../src/db/schema.js';

const ADMIN = { 'X-Demo-Role': 'ADMIN', 'X-Demo-User': 'admin-1' };
const TECH = { 'X-Demo-Role': 'TECHNICIAN', 'X-Demo-User': 'tech-1' };
const AUDITOR = { 'X-Demo-Role': 'AUDITOR', 'X-Demo-User': 'auditor-1' };

describe('Asset Service /v1/assets (e2e, PostgreSQL in memory)', () => {
  let app: INestApplication<App>;
  let client: PGlite;

  beforeEach(async () => {
    client = new PGlite();
    const db = drizzle(client, { schema });
    await migrate(db, MIGRATION_CONFIG);

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PG_POOL)
      .useValue({ end: async () => undefined })
      .overrideProvider(DATABASE)
      .useValue(db)
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
    await client.close();
  });

  const createCompressor = () =>
    request(app.getHttpServer()).post('/v1/assets').set(ADMIN).send({
      assetCode: 'ACT-0001',
      name: 'Compresor de aire',
      model: 'GA 37',
    });

  it('lets an admin create an asset and records its history', async () => {
    const created = await createCompressor().expect(201);
    expect(created.body).toMatchObject({
      assetCode: 'ACT-0001',
      status: 'OPERATIONAL',
      isActive: true,
      version: 1,
    });

    const history = await request(app.getHttpServer())
      .get(`/v1/assets/${created.body.id}/history`)
      .set(AUDITOR)
      .expect(200);
    expect(history.body).toHaveLength(1);
    expect(history.body[0]).toMatchObject({
      operation: 'CREATE',
      actorId: 'admin-1',
    });
  });

  it('lists assets for every role and searches by name', async () => {
    await createCompressor().expect(201);
    const page = await request(app.getHttpServer())
      .get('/v1/assets?q=compresor')
      .set(TECH)
      .expect(200);
    expect(page.body).toMatchObject({ total: 1, limit: 50, offset: 0 });
    expect(page.body.items[0].assetCode).toBe('ACT-0001');
  });

  it('filters the list by status (CP-22)', async () => {
    await createCompressor().expect(201);
    await request(app.getHttpServer())
      .post('/v1/assets')
      .set(ADMIN)
      .send({
        assetCode: 'ACT-0002',
        name: 'Caldera',
        model: 'B-200',
        status: 'UNDER_MAINTENANCE',
      })
      .expect(201);
    const page = await request(app.getHttpServer())
      .get('/v1/assets?status=UNDER_MAINTENANCE')
      .set(TECH)
      .expect(200);
    expect(
      page.body.items.map((a: { assetCode: string }) => a.assetCode),
    ).toEqual(['ACT-0002']);
    await request(app.getHttpServer())
      .get('/v1/assets?status=BROKEN')
      .set(TECH)
      .expect(400);
  });

  it('forbids technicians from creating assets (RBAC)', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/assets')
      .set(TECH)
      .send({ assetCode: 'ACT-0002', name: 'Torno', model: 'X1' })
      .expect(403);
    expect(res.headers['content-type']).toContain('application/problem+json');
  });

  it('rejects calls without identity', async () => {
    await request(app.getHttpServer()).get('/v1/assets').expect(401);
  });

  it('returns 409 for a duplicated asset code', async () => {
    await createCompressor().expect(201);
    const res = await createCompressor().expect(409);
    expect(res.body.title).toBe('El código de activo ya existe');
  });

  it('returns 400 with details for invalid data', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/assets')
      .set(ADMIN)
      .send({ assetCode: 'act 1', name: '', model: 'X' })
      .expect(400);
    expect(res.body.detail).toContain('assetCode');
  });

  it('applies optimistic locking on update', async () => {
    const { body: asset } = await createCompressor().expect(201);
    const update = {
      name: 'Compresor de aire 1',
      model: 'GA 37',
      status: 'UNDER_MAINTENANCE',
      version: 1,
    };

    const ok = await request(app.getHttpServer())
      .put(`/v1/assets/${asset.id}`)
      .set(ADMIN)
      .send(update)
      .expect(200);
    expect(ok.body).toMatchObject({ status: 'UNDER_MAINTENANCE', version: 2 });

    await request(app.getHttpServer())
      .put(`/v1/assets/${asset.id}`)
      .set(ADMIN)
      .send(update)
      .expect(409);
  });

  it('deactivates logically: the asset leaves the list but its history stays', async () => {
    const { body: asset } = await createCompressor().expect(201);
    await request(app.getHttpServer())
      .delete(`/v1/assets/${asset.id}`)
      .set(ADMIN)
      .send({ reason: 'Equipo reemplazado' })
      .expect(204);

    const active = await request(app.getHttpServer())
      .get('/v1/assets')
      .set(ADMIN)
      .expect(200);
    expect(active.body.total).toBe(0);

    const all = await request(app.getHttpServer())
      .get('/v1/assets?includeInactive=true')
      .set(ADMIN)
      .expect(200);
    expect(all.body.items[0]).toMatchObject({
      isActive: false,
      deactivationReason: 'Equipo reemplazado',
    });

    const history = await request(app.getHttpServer())
      .get(`/v1/assets/${asset.id}/history`)
      .set(ADMIN)
      .expect(200);
    expect(history.body.map((h: { operation: string }) => h.operation)).toEqual(
      ['CREATE', 'DEACTIVATE'],
    );
  });

  it('returns the request id it received', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/assets')
      .set(ADMIN)
      .set('X-Request-Id', 'req-42')
      .expect(200);
    expect(res.headers['x-request-id']).toBe('req-42');
  });

  it('answers the health probes without identity', async () => {
    await request(app.getHttpServer()).get('/health/live').expect(200);
    const ready = await request(app.getHttpServer())
      .get('/health/ready')
      .expect(200);
    expect(ready.body.database).toBe('up');
  });
});
