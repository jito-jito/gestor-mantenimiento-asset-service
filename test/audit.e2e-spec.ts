import request from 'supertest';
import { ADMIN, AUDITOR, TECH, startTestApp } from './test-app.js';

describe('Asset Service /v1/audit/assets', () => {
  let ctx: Awaited<ReturnType<typeof startTestApp>>;
  beforeEach(async () => (ctx = await startTestApp()));
  afterEach(() => ctx.close());
  const api = () => request(ctx.app.getHttpServer());

  it('shows asset and catalog changes, newest first, to auditors only', async () => {
    await api()
      .post('/v1/assets')
      .set(ADMIN)
      .send({ assetCode: 'ACT-0400', name: 'Bomba', model: 'B2' });
    await api()
      .post('/v1/sites')
      .set(ADMIN)
      .send({ siteCode: 'PLT-04', name: 'Bodega' });

    const all = await api().get('/v1/audit/assets').set(AUDITOR).expect(200);
    expect(all.body.total).toBe(2);
    expect(all.body.items.map((i: { entity: string }) => i.entity)).toEqual([
      'SITE',
      'ASSET',
    ]);
    expect(all.body.items[0]).toMatchObject({
      operation: 'CREATE',
      actorId: 'admin-1',
    });

    const sites = await api()
      .get('/v1/audit/assets?entity=SITE')
      .set(ADMIN)
      .expect(200);
    expect(sites.body.total).toBe(1);

    await api().get('/v1/audit/assets').set(TECH).expect(403);
  });
});
