import { sql } from 'drizzle-orm';
import request from 'supertest';
import { ADMIN, startTestApp } from './test-app.js';

/** H06: the database itself rejects changes to the history tables. */
describe('Asset Service append-only history', () => {
  let ctx: Awaited<ReturnType<typeof startTestApp>>;
  beforeEach(async () => (ctx = await startTestApp()));
  afterEach(() => ctx.close());

  it('rejects UPDATE, DELETE and TRUNCATE on the history tables', async () => {
    await request(ctx.app.getHttpServer())
      .post('/v1/assets')
      .set(ADMIN)
      .send({ assetCode: 'ACT-0900', name: 'Torno', model: 'T-1' })
      .expect(201);
    for (const table of ['asset_history', 'catalog_history']) {
      for (const statement of [
        `UPDATE assets.${table} SET id = id`,
        `DELETE FROM assets.${table}`,
        `TRUNCATE assets.${table}`,
      ]) {
        // Drizzle wraps the database error: its message is in `cause`.
        const error = await ctx.db.execute(sql.raw(statement)).then(
          () => 'no error',
          (e: Error & { cause?: Error }) => e.cause?.message ?? e.message,
        );
        expect(error, statement).toMatch(/solo inserción/);
      }
    }
  });
});
