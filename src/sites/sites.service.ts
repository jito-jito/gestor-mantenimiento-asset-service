import { Inject, Injectable } from '@nestjs/common';
import { and, count, eq, ilike, inArray, or, type SQL } from 'drizzle-orm';
import { recordCatalogChange } from '../common/catalog-history.js';
import {
  isUniqueViolation,
  likeTerm,
  type Page,
} from '../common/db-helpers.js';
import type { ListQuery } from '../common/dto.js';
import { ProblemException } from '../common/problem.js';
import type { Actor } from '../common/request-context.js';
import { DATABASE, type Database } from '../db/database.module.js';
import { assetSites, assets, sites, type SiteRow } from '../db/schema.js';
import type {
  CreateSiteDto,
  SetAssetSitesDto,
  UpdateSiteDto,
} from './sites.dto.js';

/** RF-10: sites, and the links between assets and sites. */
@Injectable()
export class SitesService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async list(query: ListQuery): Promise<Page<SiteRow>> {
    const filters: SQL[] = [];
    if (!query.includeInactive) filters.push(eq(sites.isActive, true));
    if (query.q) {
      const term = likeTerm(query.q);
      filters.push(or(ilike(sites.siteCode, term), ilike(sites.name, term))!);
    }
    const where = filters.length ? and(...filters) : undefined;
    const [items, [{ total }]] = await Promise.all([
      this.db
        .select()
        .from(sites)
        .where(where)
        .orderBy(sites.siteCode)
        .limit(query.limit)
        .offset(query.offset),
      this.db.select({ total: count() }).from(sites).where(where),
    ]);
    return { items, total, limit: query.limit, offset: query.offset };
  }

  async get(id: string): Promise<SiteRow & { assetCount: number }> {
    const [row] = await this.db.select().from(sites).where(eq(sites.id, id));
    if (!row) throw new ProblemException(404, 'El sitio no existe');
    const [{ assetCount }] = await this.db
      .select({ assetCount: count() })
      .from(assetSites)
      .where(eq(assetSites.siteId, id));
    return { ...row, assetCount };
  }

  async assetsOfSite(id: string) {
    await this.get(id);
    return this.db
      .select({
        id: assets.id,
        assetCode: assets.assetCode,
        name: assets.name,
        status: assets.status,
      })
      .from(assetSites)
      .innerJoin(assets, eq(assets.id, assetSites.assetId))
      .where(and(eq(assetSites.siteId, id), eq(assets.isActive, true)))
      .orderBy(assets.assetCode);
  }

  async create(dto: CreateSiteDto, actor: Actor, requestId: string) {
    try {
      return await this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(sites)
          .values({
            siteCode: dto.siteCode,
            name: dto.name,
            address: dto.address,
          })
          .returning();
        await recordCatalogChange(tx, {
          entity: 'SITE',
          entityId: row.id,
          operation: 'CREATE',
          changeData: { after: row },
          actor,
          requestId,
        });
        return row;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ProblemException(
          409,
          'El código de sitio ya existe',
          `Ya hay un sitio con código ${dto.siteCode}`,
        );
      }
      throw error;
    }
  }

  async update(
    id: string,
    dto: UpdateSiteDto,
    actor: Actor,
    requestId: string,
  ) {
    return this.db.transaction(async (tx) => {
      const [before] = await tx.select().from(sites).where(eq(sites.id, id));
      if (!before || !before.isActive) {
        throw new ProblemException(
          404,
          'El sitio no existe o fue dado de baja',
        );
      }
      const [after] = await tx
        .update(sites)
        .set({
          name: dto.name,
          address: dto.address ?? null,
          version: before.version + 1,
          updatedAt: new Date(),
        })
        .where(and(eq(sites.id, id), eq(sites.version, dto.version)))
        .returning();
      if (!after) throw versionConflict('sitio', dto.version, before.version);
      await recordCatalogChange(tx, {
        entity: 'SITE',
        entityId: id,
        operation: 'UPDATE',
        changeData: { before, after },
        actor,
        requestId,
      });
      return after;
    });
  }

  async deactivate(
    id: string,
    reason: string,
    actor: Actor,
    requestId: string,
  ) {
    await this.db.transaction(async (tx) => {
      const [after] = await tx
        .update(sites)
        .set({
          isActive: false,
          deactivationReason: reason,
          updatedAt: new Date(),
        })
        .where(and(eq(sites.id, id), eq(sites.isActive, true)))
        .returning();
      if (!after) {
        throw new ProblemException(
          404,
          'El sitio no existe o ya fue dado de baja',
        );
      }
      await recordCatalogChange(tx, {
        entity: 'SITE',
        entityId: id,
        operation: 'DEACTIVATE',
        changeData: { reason },
        actor,
        requestId,
      });
    });
  }

  async sitesOfAsset(assetId: string): Promise<SiteRow[]> {
    await this.requireAsset(assetId);
    const rows = await this.db
      .select({ site: sites })
      .from(assetSites)
      .innerJoin(sites, eq(sites.id, assetSites.siteId))
      .where(eq(assetSites.assetId, assetId))
      .orderBy(sites.siteCode);
    return rows.map((r) => r.site);
  }

  /** Replaces the asset's sites. Only active sites can be linked; the change is audited. */
  async setSitesOfAsset(
    assetId: string,
    dto: SetAssetSitesDto,
    actor: Actor,
    requestId: string,
  ): Promise<SiteRow[]> {
    const siteIds = [...new Set(dto.siteIds)];
    await this.db.transaction(async (tx) => {
      const [asset] = await tx
        .select()
        .from(assets)
        .where(eq(assets.id, assetId));
      if (!asset || !asset.isActive) {
        throw new ProblemException(
          404,
          'El activo no existe o fue dado de baja',
        );
      }
      if (siteIds.length) {
        const found = await tx
          .select({ id: sites.id })
          .from(sites)
          .where(and(inArray(sites.id, siteIds), eq(sites.isActive, true)));
        if (found.length !== siteIds.length) {
          throw new ProblemException(
            422,
            'Hay sitios que no existen o están dados de baja',
          );
        }
      }
      const before = await tx
        .select({ siteId: assetSites.siteId })
        .from(assetSites)
        .where(eq(assetSites.assetId, assetId));
      await tx.delete(assetSites).where(eq(assetSites.assetId, assetId));
      if (siteIds.length) {
        await tx
          .insert(assetSites)
          .values(siteIds.map((siteId) => ({ assetId, siteId })));
      }
      await recordCatalogChange(tx, {
        entity: 'ASSET_SITES',
        entityId: assetId,
        operation: 'UPDATE',
        changeData: { before: before.map((b) => b.siteId), after: siteIds },
        actor,
        requestId,
      });
    });
    return this.sitesOfAsset(assetId);
  }

  private async requireAsset(assetId: string) {
    const [asset] = await this.db
      .select({ id: assets.id })
      .from(assets)
      .where(eq(assets.id, assetId));
    if (!asset) throw new ProblemException(404, 'El activo no existe');
  }
}

export function versionConflict(what: string, sent: number, current: number) {
  return new ProblemException(
    409,
    `Otra persona modificó este ${what}`,
    `La versión enviada (${sent}) no es la actual (${current}). Recarga y vuelve a aplicar los cambios.`,
  );
}
