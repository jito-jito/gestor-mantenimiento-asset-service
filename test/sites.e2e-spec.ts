import request from 'supertest';
import { ADMIN, AUDITOR, TECH, startTestApp } from './test-app.js';

describe('Asset Service /v1/sites and asset links (RF-10)', () => {
  let ctx: Awaited<ReturnType<typeof startTestApp>>;
  beforeEach(async () => (ctx = await startTestApp()));
  afterEach(() => ctx.close());

  const api = () => request(ctx.app.getHttpServer());
  const newSite = (siteCode: string) =>
    api()
      .post('/v1/sites')
      .set(ADMIN)
      .send({ siteCode, name: `Planta ${siteCode}` });
  const newAsset = () =>
    api()
      .post('/v1/assets')
      .set(ADMIN)
      .send({ assetCode: 'ACT-0100', name: 'Torno CNC', model: 'X1' });

  it('creates, lists, edits with version and deactivates a site', async () => {
    const site = (await newSite('PLT-01').expect(201)).body;
    expect(site).toMatchObject({
      siteCode: 'PLT-01',
      version: 1,
      isActive: true,
    });

    const listed = await api().get('/v1/sites?q=plt').set(TECH).expect(200);
    expect(listed.body.total).toBe(1);

    await api()
      .put(`/v1/sites/${site.id}`)
      .set(ADMIN)
      .send({ name: 'Planta norte', address: 'Ruta 5 km 10', version: 1 })
      .expect(200);
    await api()
      .put(`/v1/sites/${site.id}`)
      .set(ADMIN)
      .send({ name: 'Otra', version: 1 })
      .expect(409);

    await api()
      .delete(`/v1/sites/${site.id}`)
      .set(ADMIN)
      .send({ reason: 'Planta cerrada' })
      .expect(204);
    expect((await api().get('/v1/sites').set(ADMIN)).body.total).toBe(0);
  });

  it('rejects a duplicated site code (409) and invalid data (400)', async () => {
    await newSite('PLT-01').expect(201);
    await newSite('PLT-01').expect(409);
    await api()
      .post('/v1/sites')
      .set(ADMIN)
      .send({ siteCode: 'mal código' })
      .expect(400);
  });

  it('only lets ADMIN manage sites (403)', async () => {
    await api()
      .post('/v1/sites')
      .set(TECH)
      .send({ siteCode: 'X', name: 'X' })
      .expect(403);
    await api()
      .post('/v1/sites')
      .set(AUDITOR)
      .send({ siteCode: 'X', name: 'X' })
      .expect(403);
  });

  it('links an asset to several sites and replaces the links', async () => {
    const asset = (await newAsset().expect(201)).body;
    const a = (await newSite('PLT-01')).body;
    const b = (await newSite('PLT-02')).body;

    const linked = await api()
      .put(`/v1/assets/${asset.id}/sites`)
      .set(ADMIN)
      .send({ siteIds: [a.id, b.id] })
      .expect(200);
    expect(linked.body.map((s: { siteCode: string }) => s.siteCode)).toEqual([
      'PLT-01',
      'PLT-02',
    ]);
    expect(
      (await api().get(`/v1/sites/${a.id}`).set(TECH)).body.assetCount,
    ).toBe(1);
    for (const site of [a, b]) {
      const assetsHere = await api()
        .get(`/v1/sites/${site.id}/assets`)
        .set(TECH)
        .expect(200);
      expect(assetsHere.body).toEqual([
        expect.objectContaining({ assetCode: 'ACT-0100', name: 'Torno CNC' }),
      ]);
    }

    await api()
      .put(`/v1/assets/${asset.id}/sites`)
      .set(ADMIN)
      .send({ siteIds: [b.id] })
      .expect(200);
    const now = await api()
      .get(`/v1/assets/${asset.id}/sites`)
      .set(AUDITOR)
      .expect(200);
    expect(now.body).toHaveLength(1);
  });

  it('does not link a deactivated site (422) or unknown asset (404)', async () => {
    const asset = (await newAsset()).body;
    const site = (await newSite('PLT-09')).body;
    await api()
      .delete(`/v1/sites/${site.id}`)
      .set(ADMIN)
      .send({ reason: 'Cerrada hoy' });
    await api()
      .put(`/v1/assets/${asset.id}/sites`)
      .set(ADMIN)
      .send({ siteIds: [site.id] })
      .expect(422);
    await api()
      .put('/v1/assets/00000000-0000-4000-8000-000000000000/sites')
      .set(ADMIN)
      .send({ siteIds: [] })
      .expect(404);
  });
});
