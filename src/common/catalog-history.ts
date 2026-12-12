import type { Database } from '../db/database.module.js';
import { catalogHistory, type CatalogEntity } from '../db/schema.js';
import type { Actor } from './request-context.js';

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

/** Appends one row to catalog_history inside the caller's transaction (append-only). */
export async function recordCatalogChange(
  tx: Tx | Database,
  entry: {
    entity: CatalogEntity;
    entityId: string;
    operation: 'CREATE' | 'UPDATE' | 'DEACTIVATE';
    changeData: unknown;
    actor: Actor;
    requestId: string;
  },
): Promise<void> {
  await tx.insert(catalogHistory).values({
    entity: entry.entity,
    entityId: entry.entityId,
    operation: entry.operation,
    changeData: entry.changeData,
    actorId: entry.actor.id,
    requestId: entry.requestId,
  });
}
