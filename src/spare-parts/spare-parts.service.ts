import { Inject, Injectable } from '@nestjs/common';
import { and, count, eq, ilike, lte, or, type SQL } from 'drizzle-orm';
import { recordCatalogChange } from '../common/catalog-history.js';
import {
  isUniqueViolation,
  likeTerm,
  type Page,
} from '../common/db-helpers.js';
import { ProblemException } from '../common/problem.js';
import type { Actor } from '../common/request-context.js';
import { DATABASE, type Database } from '../db/database.module.js';
import { spareParts, type SparePartRow } from '../db/schema.js';
import { versionConflict } from '../sites/sites.service.js';
import type {
  CreateSparePartDto,
  ListSparePartsQuery,
  UpdateSparePartDto,
} from './spare-parts.dto.js';

export type SparePart = SparePartRow & { belowMinimum: boolean };

const withFlag = (row: SparePartRow): SparePart => ({
  ...row,
  belowMinimum: row.stock <= row.minStock,
});

/** RF-08: spare parts and supplies with stock and minimum stock. */
@Injectable()
export class SparePartsService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async list(query: ListSparePartsQuery): Promise<Page<SparePart>> {
    const filters: SQL[] = [];
    if (!query.includeInactive) filters.push(eq(spareParts.isActive, true));
    if (query.belowMinimum)
      filters.push(lte(spareParts.stock, spareParts.minStock));
    if (query.q) {
      const term = likeTerm(query.q);
      filters.push(
        or(ilike(spareParts.partCode, term), ilike(spareParts.name, term))!,
      );
    }
    const where = filters.length ? and(...filters) : undefined;
    const [items, [{ total }]] = await Promise.all([
      this.db
        .select()
        .from(spareParts)
        .where(where)
        .orderBy(spareParts.partCode)
        .limit(query.limit)
        .offset(query.offset),
      this.db.select({ total: count() }).from(spareParts).where(where),
    ]);
    return {
      items: items.map(withFlag),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  async get(id: string): Promise<SparePart> {
    const [row] = await this.db
      .select()
      .from(spareParts)
      .where(eq(spareParts.id, id));
    if (!row) throw new ProblemException(404, 'El repuesto no existe');
    return withFlag(row);
  }

  async create(dto: CreateSparePartDto, actor: Actor, requestId: string) {
    try {
      const row = await this.db.transaction(async (tx) => {
        const [created] = await tx
          .insert(spareParts)
          .values({
            partCode: dto.partCode,
            name: dto.name,
            unit: dto.unit,
            stock: dto.stock,
            minStock: dto.minStock,
          })
          .returning();
        await recordCatalogChange(tx, {
          entity: 'SPARE_PART',
          entityId: created.id,
          operation: 'CREATE',
          changeData: { after: created },
          actor,
          requestId,
        });
        return created;
      });
      return withFlag(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ProblemException(
          409,
          'El código de repuesto ya existe',
          `Ya hay un repuesto con código ${dto.partCode}`,
        );
      }
      throw error;
    }
  }

  async update(
    id: string,
    dto: UpdateSparePartDto,
    actor: Actor,
    requestId: string,
  ) {
    const row = await this.db.transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(spareParts)
        .where(eq(spareParts.id, id));
      if (!before || !before.isActive) {
        throw new ProblemException(
          404,
          'El repuesto no existe o fue dado de baja',
        );
      }
      const [after] = await tx
        .update(spareParts)
        .set({
          name: dto.name,
          unit: dto.unit,
          stock: dto.stock,
          minStock: dto.minStock,
          version: before.version + 1,
          updatedAt: new Date(),
        })
        .where(and(eq(spareParts.id, id), eq(spareParts.version, dto.version)))
        .returning();
      if (!after)
        throw versionConflict('repuesto', dto.version, before.version);
      await recordCatalogChange(tx, {
        entity: 'SPARE_PART',
        entityId: id,
        operation: 'UPDATE',
        changeData: { before, after },
        actor,
        requestId,
      });
      return after;
    });
    return withFlag(row);
  }

  async deactivate(
    id: string,
    reason: string,
    actor: Actor,
    requestId: string,
  ) {
    await this.db.transaction(async (tx) => {
      const [after] = await tx
        .update(spareParts)
        .set({
          isActive: false,
          deactivationReason: reason,
          updatedAt: new Date(),
        })
        .where(and(eq(spareParts.id, id), eq(spareParts.isActive, true)))
        .returning();
      if (!after) {
        throw new ProblemException(
          404,
          'El repuesto no existe o ya fue dado de baja',
        );
      }
      await recordCatalogChange(tx, {
        entity: 'SPARE_PART',
        entityId: id,
        operation: 'DEACTIVATE',
        changeData: { reason },
        actor,
        requestId,
      });
    });
  }
}
