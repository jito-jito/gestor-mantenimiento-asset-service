import request from 'supertest';
import { ADMIN, startTestApp } from './test-app.js';

describe('Asset Service /internal/v1/assets (Maintenance → Asset)', () => {
  let ctx: Awaited<ReturnType<typeof startTestApp>>;
  beforeAll(() => (process.env.INTERNAL_API_KEY = 'test-internal-key-123'));
  afterAll(() => delete process.env.INTERNAL_API_KEY);
  beforeEach(async () => (ctx = await startTestApp()));
  afterEach(() => ctx.close());

  const api = () => request(ctx.app.getHttpServer());
  const SERVICE = { 'X-Internal-Key': 'test-internal-key-123' };

  it('returns the asset summary to a service with the key', async () => {
    const asset = (
      await api()
        .post('/v1/assets')
        .set(ADMIN)
        .send({ assetCode: 'ACT-0300', name: 'Caldera', model: 'C1' })
    ).body;
    const res = await api()
      .get(`/internal/v1/assets/${asset.id}`)
      .set(SERVICE)
      .expect(200);
    expect(res.body).toEqual({
      id: asset.id,
      assetCode: 'ACT-0300',
      name: 'Caldera',
      status: 'OPERATIONAL',
      isActive: true,
    });
  });

  it('answers 404 for an unknown asset and 401 to users without the key', async () => {
    await api()
      .get('/internal/v1/assets/00000000-0000-4000-8000-000000000000')
      .set(SERVICE)
      .expect(404);
    await api()
      .get('/internal/v1/assets/00000000-0000-4000-8000-000000000000')
      .set(ADMIN)
      .expect(401);
  });
});
