import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, ilike, or, type SQL } from 'drizzle-orm';
import type { Actor } from '../common/request-context.js';
import { ProblemException } from '../common/problem.js';
import { DATABASE, type Database } from '../db/database.module.js';
import { assetHistory, assets, type AssetRow } from '../db/schema.js';
import type {
  CreateAssetDto,
  ListAssetsQuery,
  UpdateAssetDto,
} from './assets.dto.js';

export interface Page<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

/** RF-01: assets. Every change and its history row are committed in one transaction. */
@Injectable()
export class AssetsService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async list(query: ListAssetsQuery): Promise<Page<AssetRow>> {
    const filters: SQL[] = [];
    if (!query.includeInactive) {
      filters.push(eq(assets.isActive, true));
    }
    if (query.q) {
      const term = `%${query.q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
      filters.push(
        or(
          ilike(assets.assetCode, term),
          ilike(assets.name, term),
          ilike(assets.model, term),
        )!,
      );
    }
    const where = filters.length ? and(...filters) : undefined;

    const [items, [{ total }]] = await Promise.all([
      this.db
        .select()
        .from(assets)
        .where(where)
        .orderBy(desc(assets.createdAt), assets.assetCode)
        .limit(query.limit)
        .offset(query.offset),
      this.db.select({ total: count() }).from(assets).where(where),
    ]);
    return { items, total, limit: query.limit, offset: query.offset };
  }

  async get(id: string): Promise<AssetRow> {
    const [row] = await this.db.select().from(assets).where(eq(assets.id, id));
    if (!row) {
      throw new ProblemException(
        404,
        'El activo no existe',
        `No hay un activo con id ${id}`,
      );
    }
    return row;
  }

  async create(
    dto: CreateAssetDto,
    actor: Actor,
    requestId: string,
  ): Promise<AssetRow> {
    try {
      return await this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(assets)
          .values({
            assetCode: dto.assetCode,
            name: dto.name,
            model: dto.model,
            status: dto.status,
          })
          .returning();
        await tx.insert(assetHistory).values({
          assetId: row.id,
          operation: 'CREATE',
          changeData: { after: row },
          actorId: actor.id,
          requestId,
        });
        return row;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ProblemException(
          409,
          'El código de activo ya existe',
          `Ya hay un activo con código ${dto.assetCode}`,
        );
      }
      throw error;
    }
  }

  async update(
    id: string,
    dto: UpdateAssetDto,
    actor: Actor,
    requestId: string,
  ): Promise<AssetRow> {
    return this.db.transaction(async (tx) => {
      const [before] = await tx.select().from(assets).where(eq(assets.id, id));
      if (!before || !before.isActive) {
        throw new ProblemException(
          404,
          'El activo no existe o fue dado de baja',
        );
      }
      const [after] = await tx
        .update(assets)
        .set({
          name: dto.name,
          model: dto.model,
          status: dto.status,
          version: before.version + 1,
          updatedAt: new Date(),
        })
        .where(and(eq(assets.id, id), eq(assets.version, dto.version)))
        .returning();
      if (!after) {
        throw new ProblemException(
          409,
          'Otra persona modificó este activo',
          `La versión enviada (${dto.version}) no es la actual (${before.version}). Recarga y vuelve a aplicar los cambios.`,
        );
      }
      await tx.insert(assetHistory).values({
        assetId: id,
        operation: 'UPDATE',
        changeData: { before, after },
        actorId: actor.id,
        requestId,
      });
      return after;
    });
  }

  /** Logical deactivation: the row stays, it only leaves the default listings. */
  async deactivate(
    id: string,
    reason: string,
    actor: Actor,
    requestId: string,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [after] = await tx
        .update(assets)
        .set({
          isActive: false,
          deactivationReason: reason,
          updatedAt: new Date(),
        })
        .where(and(eq(assets.id, id), eq(assets.isActive, true)))
        .returning();
      if (!after) {
        throw new ProblemException(
          404,
          'El activo no existe o ya fue dado de baja',
        );
      }
      await tx.insert(assetHistory).values({
        assetId: id,
        operation: 'DEACTIVATE',
        changeData: { reason },
        actorId: actor.id,
        requestId,
      });
    });
  }

  history(id: string) {
    return this.db
      .select()
      .from(assetHistory)
      .where(eq(assetHistory.assetId, id))
      .orderBy(assetHistory.occurredAt);
  }
}

function isUniqueViolation(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; current && depth < 3; depth++) {
    if ((current as { code?: string }).code === '23505') {
      return true;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}
