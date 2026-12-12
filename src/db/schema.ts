import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

/** Asset Service owns the `assets` schema. No other service reads these tables directly. */
export const assetsSchema = pgSchema('assets');

export const assetStatus = assetsSchema.enum('asset_status', [
  'OPERATIONAL',
  'UNDER_MAINTENANCE',
  'OUT_OF_SERVICE',
]);

export const assets = assetsSchema.table('assets', {
  id: uuid('id').primaryKey().defaultRandom(),
  assetCode: varchar('asset_code', { length: 30 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull(),
  model: varchar('model', { length: 120 }).notNull(),
  status: assetStatus('status').notNull().default('OPERATIONAL'),
  isActive: boolean('is_active').notNull().default(true),
  deactivationReason: text('deactivation_reason'),
  version: integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const historyOperation = assetsSchema.enum('history_operation', [
  'CREATE',
  'UPDATE',
  'DEACTIVATE',
]);

/**
 * Append-only history, written in the same transaction as the change. The service code never
 * updates or deletes it. Pending for Azure: grant the runtime SQL user only INSERT and SELECT here.
 */
export const assetHistory = assetsSchema.table(
  'asset_history',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    assetId: uuid('asset_id')
      .notNull()
      .references(() => assets.id),
    operation: historyOperation('operation').notNull(),
    changeData: jsonb('change_data').notNull(),
    actorId: varchar('actor_id', { length: 100 }).notNull(),
    requestId: varchar('request_id', { length: 100 }),
    occurredAt: timestamp('occurred_at', { withTimezone: true })
      .notNull()
      .default(sql`now()`),
  },
  (table) => [
    index('asset_history_asset_occurred_idx').on(
      table.assetId,
      table.occurredAt,
    ),
  ],
);

/** RF-10: sites (work places). An asset can be linked to one or more sites. */
export const sites = assetsSchema.table('sites', {
  id: uuid('id').primaryKey().defaultRandom(),
  siteCode: varchar('site_code', { length: 30 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull(),
  address: varchar('address', { length: 200 }),
  isActive: boolean('is_active').notNull().default(true),
  deactivationReason: text('deactivation_reason'),
  version: integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const assetSites = assetsSchema.table(
  'asset_sites',
  {
    assetId: uuid('asset_id')
      .notNull()
      .references(() => assets.id),
    siteId: uuid('site_id')
      .notNull()
      .references(() => sites.id),
    linkedAt: timestamp('linked_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.assetId, table.siteId] })],
);

/** RF-08: spare parts and supplies, with stock and minimum stock. */
export const spareParts = assetsSchema.table('spare_parts', {
  id: uuid('id').primaryKey().defaultRandom(),
  partCode: varchar('part_code', { length: 30 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull(),
  unit: varchar('unit', { length: 20 }).notNull().default('unidad'),
  stock: integer('stock').notNull().default(0),
  minStock: integer('min_stock').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  deactivationReason: text('deactivation_reason'),
  version: integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** RF-09: technical documents of an asset. The file lives in S3 (or local disk in development). */
export const assetDocuments = assetsSchema.table(
  'asset_documents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    assetId: uuid('asset_id')
      .notNull()
      .references(() => assets.id),
    title: varchar('title', { length: 150 }).notNull(),
    fileName: varchar('file_name', { length: 200 }).notNull(),
    contentType: varchar('content_type', { length: 100 }).notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    storageKey: varchar('storage_key', { length: 300 }).notNull(),
    isActive: boolean('is_active').notNull().default(true),
    deactivationReason: text('deactivation_reason'),
    version: integer('version').notNull().default(1),
    uploadedBy: varchar('uploaded_by', { length: 100 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index('asset_documents_asset_idx').on(table.assetId)],
);

export const catalogEntity = assetsSchema.enum('catalog_entity', [
  'SITE',
  'ASSET_SITES',
  'SPARE_PART',
  'DOCUMENT',
]);

/** Append-only history for sites, spare parts, documents and asset-site links. */
export const catalogHistory = assetsSchema.table(
  'catalog_history',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    entity: catalogEntity('entity').notNull(),
    entityId: uuid('entity_id').notNull(),
    operation: historyOperation('operation').notNull(),
    changeData: jsonb('change_data').notNull(),
    actorId: varchar('actor_id', { length: 100 }).notNull(),
    requestId: varchar('request_id', { length: 100 }),
    occurredAt: timestamp('occurred_at', { withTimezone: true })
      .notNull()
      .default(sql`now()`),
  },
  (table) => [
    index('catalog_history_entity_idx').on(
      table.entity,
      table.entityId,
      table.occurredAt,
    ),
  ],
);

export type AssetRow = typeof assets.$inferSelect;
export type SiteRow = typeof sites.$inferSelect;
export type SparePartRow = typeof spareParts.$inferSelect;
export type DocumentRow = typeof assetDocuments.$inferSelect;
export type CatalogEntity = (typeof catalogEntity.enumValues)[number];
export type AssetStatus = (typeof assetStatus.enumValues)[number];
