import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ListQuery, ReasonDto } from '../common/dto.js';
import {
  type Actor,
  CurrentActor,
  RequestId,
  Roles,
} from '../common/request-context.js';
import { CreateSiteDto, SetAssetSitesDto, UpdateSiteDto } from './sites.dto.js';
import { SitesService } from './sites.service.js';

/** RF-10. Managing sites is ADMIN only; everyone can read them (section 4.3). */
@Controller('v1')
export class SitesController {
  constructor(private readonly sites: SitesService) {}

  @Get('sites')
  @Roles('ADMIN', 'TECHNICIAN', 'AUDITOR')
  list(@Query() query: ListQuery) {
    return this.sites.list(query);
  }

  @Get('sites/:id')
  @Roles('ADMIN', 'TECHNICIAN', 'AUDITOR')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.sites.get(id);
  }

  /** DEF-08: active assets installed at a site (CP-58: each site lists its assets). */
  @Get('sites/:id/assets')
  @Roles('ADMIN', 'TECHNICIAN', 'AUDITOR')
  assetsOfSite(@Param('id', ParseUUIDPipe) id: string) {
    return this.sites.assetsOfSite(id);
  }

  @Post('sites')
  @Roles('ADMIN')
  create(
    @Body() dto: CreateSiteDto,
    @CurrentActor() actor: Actor,
    @RequestId() requestId: string,
  ) {
    return this.sites.create(dto, actor, requestId);
  }

  @Put('sites/:id')
  @Roles('ADMIN')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSiteDto,
    @CurrentActor() actor: Actor,
    @RequestId() requestId: string,
  ) {
    return this.sites.update(id, dto, actor, requestId);
  }

  @Delete('sites/:id')
  @Roles('ADMIN')
  @HttpCode(204)
  async deactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
    @CurrentActor() actor: Actor,
    @RequestId() requestId: string,
  ): Promise<void> {
    await this.sites.deactivate(id, dto.reason, actor, requestId);
  }

  @Get('assets/:id/sites')
  @Roles('ADMIN', 'TECHNICIAN', 'AUDITOR')
  sitesOfAsset(@Param('id', ParseUUIDPipe) id: string) {
    return this.sites.sitesOfAsset(id);
  }

  @Put('assets/:id/sites')
  @Roles('ADMIN')
  setSitesOfAsset(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetAssetSitesDto,
    @CurrentActor() actor: Actor,
    @RequestId() requestId: string,
  ) {
    return this.sites.setSitesOfAsset(id, dto, actor, requestId);
  }
}
