import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import {
  DATABASE,
  MIGRATION_CONFIG,
  PG_POOL,
} from '../src/db/database.module.js';
import * as schema from '../src/db/schema.js';
import {
  DOCUMENT_STORAGE,
  MemoryDocumentStorage,
} from '../src/documents/document-storage.js';

export const ADMIN = { 'X-Demo-Role': 'ADMIN', 'X-Demo-User': 'admin-1' };
export const TECH = { 'X-Demo-Role': 'TECHNICIAN', 'X-Demo-User': 'tech-1' };
export const AUDITOR = { 'X-Demo-Role': 'AUDITOR', 'X-Demo-User': 'auditor-1' };

/** The whole service on an in-memory PostgreSQL (PGlite) with the real migrations. */
export async function startTestApp(): Promise<{
  app: INestApplication<App>;
  storage: MemoryDocumentStorage;
  db: ReturnType<typeof drizzle<typeof schema>>;
  close: () => Promise<void>;
}> {
  const storage = new MemoryDocumentStorage();
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, MIGRATION_CONFIG);
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PG_POOL)
    .useValue({ end: async () => undefined })
    .overrideProvider(DATABASE)
    .useValue(db)
    .overrideProvider(DOCUMENT_STORAGE)
    .useValue(storage)
    .compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  await app.init();
  return {
    app,
    storage,
    db,
    close: async () => {
      await app.close();
      await client.close();
    },
  };
}
