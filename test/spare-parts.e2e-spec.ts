import request from 'supertest';
import { ADMIN, AUDITOR, TECH, startTestApp } from './test-app.js';

describe('Asset Service /v1/spare-parts (RF-08)', () => {
  let ctx: Awaited<ReturnType<typeof startTestApp>>;
  beforeEach(async () => (ctx = await startTestApp()));
  afterEach(() => ctx.close());

  const api = () => request(ctx.app.getHttpServer());
  const newPart = (partCode: string, stock: number, minStock: number) =>
    api()
      .post('/v1/spare-parts')
      .set(ADMIN)
      .send({
        partCode,
        name: `Filtro ${partCode}`,
        unit: 'unidad',
        stock,
        minStock,
      });

  it('creates parts and flags the ones at or below minimum stock', async () => {
    const ok = (await newPart('REP-01', 10, 3).expect(201)).body;
    expect(ok.belowMinimum).toBe(false);
    const low = (await newPart('REP-02', 2, 2).expect(201)).body;
    expect(low.belowMinimum).toBe(true);

    const below = await api()
      .get('/v1/spare-parts?belowMinimum=true')
      .set(TECH)
      .expect(200);
    expect(
      below.body.items.map((p: { partCode: string }) => p.partCode),
    ).toEqual(['REP-02']);
  });

  it('updates stock with optimistic locking', async () => {
    const part = (await newPart('REP-01', 10, 3)).body;
    const updated = await api()
      .put(`/v1/spare-parts/${part.id}`)
      .set(ADMIN)
      .send({
        name: part.name,
        unit: 'unidad',
        stock: 1,
        minStock: 3,
        version: 1,
      })
      .expect(200);
    expect(updated.body).toMatchObject({
      stock: 1,
      version: 2,
      belowMinimum: true,
    });
    await api()
      .put(`/v1/spare-parts/${part.id}`)
      .set(ADMIN)
      .send({
        name: part.name,
        unit: 'unidad',
        stock: 5,
        minStock: 3,
        version: 1,
      })
      .expect(409);
  });

  it('rejects negative stock (400), duplicates (409) and non-admins (403)', async () => {
    await newPart('REP-01', -1, 0).expect(400);
    await newPart('REP-01', 1, 0).expect(201);
    await newPart('REP-01', 1, 0).expect(409);
    await api()
      .post('/v1/spare-parts')
      .set(TECH)
      .send({ partCode: 'X', name: 'X', stock: 1, minStock: 0 })
      .expect(403);
    await api().get('/v1/spare-parts').set(AUDITOR).expect(200);
  });

  it('deactivates a part with a reason', async () => {
    const part = (await newPart('REP-01', 1, 0)).body;
    await api()
      .delete(`/v1/spare-parts/${part.id}`)
      .set(ADMIN)
      .send({})
      .expect(400);
    await api()
      .delete(`/v1/spare-parts/${part.id}`)
      .set(ADMIN)
      .send({ reason: 'Descontinuado' })
      .expect(204);
    expect((await api().get('/v1/spare-parts').set(ADMIN)).body.total).toBe(0);
  });
});
