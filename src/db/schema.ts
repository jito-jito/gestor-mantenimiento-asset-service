import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgSchema,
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

export type AssetRow = typeof assets.$inferSelect;
export type AssetStatus = (typeof assetStatus.enumValues)[number];
