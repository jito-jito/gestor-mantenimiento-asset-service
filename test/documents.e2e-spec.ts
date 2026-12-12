import request from 'supertest';
import { ADMIN, AUDITOR, TECH, startTestApp } from './test-app.js';

describe('Asset Service /v1/assets/:id/documents (RF-09)', () => {
  let ctx: Awaited<ReturnType<typeof startTestApp>>;
  let assetId: string;
  beforeEach(async () => {
    ctx = await startTestApp();
    const asset = await api()
      .post('/v1/assets')
      .set(ADMIN)
      .send({ assetCode: 'ACT-0200', name: 'Prensa', model: 'P-9' });
    assetId = asset.body.id;
  });
  afterEach(() => ctx.close());

  const api = () => request(ctx.app.getHttpServer());
  const upload = (
    headers = ADMIN,
    type = 'application/pdf',
    name = 'manual.pdf',
  ) =>
    api()
      .post(`/v1/assets/${assetId}/documents`)
      .set(headers)
      .field('title', 'Manual de operación')
      .attach('file', Buffer.from('%PDF-1.7 manual'), {
        filename: name,
        contentType: type,
      });

  it('uploads a document, lists it and lets a technician download it', async () => {
    const doc = (await upload().expect(201)).body;
    expect(doc).toMatchObject({
      title: 'Manual de operación',
      fileName: 'manual.pdf',
      version: 1,
    });
    expect(doc.storageKey).toBeUndefined();
    expect(ctx.storage.files.size).toBe(1);

    const list = await api()
      .get(`/v1/assets/${assetId}/documents`)
      .set(AUDITOR)
      .expect(200);
    expect(list.body).toHaveLength(1);

    const file = await api()
      .get(`/v1/assets/${assetId}/documents/${doc.id}/content`)
      .set(TECH)
      .buffer(true)
      .expect(200);
    expect(file.headers['content-type']).toContain('application/pdf');
    expect(file.headers['content-disposition']).toContain('manual.pdf');
    expect(Buffer.from(file.body).toString()).toBe('%PDF-1.7 manual');
  });

  it('renames with optimistic locking and deactivates with a reason', async () => {
    const doc = (await upload()).body;
    await api()
      .put(`/v1/assets/${assetId}/documents/${doc.id}`)
      .set(ADMIN)
      .send({ title: 'Manual v2', version: 1 })
      .expect(200);
    await api()
      .put(`/v1/assets/${assetId}/documents/${doc.id}`)
      .set(ADMIN)
      .send({ title: 'Manual v3', version: 1 })
      .expect(409);
    await api()
      .delete(`/v1/assets/${assetId}/documents/${doc.id}`)
      .set(ADMIN)
      .send({ reason: 'Reemplazado por otra versión' })
      .expect(204);
    expect(
      (await api().get(`/v1/assets/${assetId}/documents`).set(ADMIN)).body,
    ).toHaveLength(0);
    await api()
      .get(`/v1/assets/${assetId}/documents/${doc.id}/content`)
      .set(ADMIN)
      .expect(404);
  });

  it('rejects a disallowed file type (422) and non-admin uploads (403)', async () => {
    await upload(ADMIN, 'application/x-msdownload', 'virus.exe').expect(422);
    await upload(TECH).expect(403);
    expect(ctx.storage.files.size).toBe(0);
  });

  it('answers 503 and creates nothing when storage is down', async () => {
    ctx.storage.failNextPut = true;
    await upload().expect(503);
    expect(
      (await api().get(`/v1/assets/${assetId}/documents`).set(ADMIN)).body,
    ).toHaveLength(0);
  });
});
