import { Controller, Get, Inject, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { and, count, desc, eq, type SQL } from 'drizzle-orm';
import { Roles } from '../common/request-context.js';
import { DATABASE, type Database } from '../db/database.module.js';
import { assetHistory, catalogEntity, catalogHistory } from '../db/schema.js';

const ENTITIES = ['ASSET', ...catalogEntity.enumValues] as const;

class AuditQuery {
  @IsOptional()
  @IsIn(ENTITIES)
  entity?: (typeof ENTITIES)[number];

  @IsOptional()
  @IsUUID()
  entityId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 50;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset: number = 0;
}

/**
 * Audit trail of the `assets` schema (assets, sites, spare parts, documents and links),
 * newest first. Read only: ADMIN and AUDITOR (section 4.3).
 */
@Controller('v1/audit')
export class AuditController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Get('assets')
  @Roles('ADMIN', 'AUDITOR')
  async list(@Query() query: AuditQuery) {
    if (query.entity === 'ASSET' || (!query.entity && query.entityId)) {
      const where = query.entityId
        ? eq(assetHistory.assetId, query.entityId)
        : undefined;
      const [rows, [{ total }]] = await Promise.all([
        this.db
          .select()
          .from(assetHistory)
          .where(where)
          .orderBy(desc(assetHistory.occurredAt))
          .limit(query.limit)
          .offset(query.offset),
        this.db.select({ total: count() }).from(assetHistory).where(where),
      ]);
      return {
        items: rows.map((r) => ({
          ...r,
          entity: 'ASSET',
          entityId: r.assetId,
        })),
        total,
        limit: query.limit,
        offset: query.offset,
      };
    }
    if (query.entity) {
      const filters: SQL[] = [eq(catalogHistory.entity, query.entity)];
      if (query.entityId)
        filters.push(eq(catalogHistory.entityId, query.entityId));
      const where = and(...filters);
      const [items, [{ total }]] = await Promise.all([
        this.db
          .select()
          .from(catalogHistory)
          .where(where)
          .orderBy(desc(catalogHistory.occurredAt))
          .limit(query.limit)
          .offset(query.offset),
        this.db.select({ total: count() }).from(catalogHistory).where(where),
      ]);
      return { items, total, limit: query.limit, offset: query.offset };
    }
    // Everything: both trails merged by date.
    const take = query.limit + query.offset;
    const [assetsRows, catalogRows, [{ a }], [{ c }]] = await Promise.all([
      this.db
        .select()
        .from(assetHistory)
        .orderBy(desc(assetHistory.occurredAt))
        .limit(take),
      this.db
        .select()
        .from(catalogHistory)
        .orderBy(desc(catalogHistory.occurredAt))
        .limit(take),
      this.db.select({ a: count() }).from(assetHistory),
      this.db.select({ c: count() }).from(catalogHistory),
    ]);
    const merged = [
      ...assetsRows.map((r) => ({
        ...r,
        entity: 'ASSET' as const,
        entityId: r.assetId,
      })),
      ...catalogRows,
    ]
      .sort((x, y) => y.occurredAt.getTime() - x.occurredAt.getTime())
      .slice(query.offset, query.offset + query.limit);
    return {
      items: merged,
      total: a + c,
      limit: query.limit,
      offset: query.offset,
    };
  }
}
