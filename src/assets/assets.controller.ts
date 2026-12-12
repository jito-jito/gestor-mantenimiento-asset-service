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
import {
  type Actor,
  CurrentActor,
  RequestId,
  Roles,
} from '../common/request-context.js';
import {
  CreateAssetDto,
  DeactivateAssetDto,
  ListAssetsQuery,
  UpdateAssetDto,
} from './assets.dto.js';
import { AssetsService } from './assets.service.js';

/** Public API for RF-01 (published through API Management). Permissions follow section 4.3 of the architecture. */
@Controller('v1/assets')
export class AssetsController {
  constructor(private readonly assets: AssetsService) {}

  @Get()
  @Roles('ADMIN', 'TECHNICIAN', 'AUDITOR')
  list(@Query() query: ListAssetsQuery) {
    return this.assets.list(query);
  }

  @Get(':id')
  @Roles('ADMIN', 'TECHNICIAN', 'AUDITOR')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.assets.get(id);
  }

  @Get(':id/history')
  @Roles('ADMIN', 'AUDITOR')
  history(@Param('id', ParseUUIDPipe) id: string) {
    return this.assets.history(id);
  }

  @Post()
  @Roles('ADMIN')
  create(
    @Body() dto: CreateAssetDto,
    @CurrentActor() actor: Actor,
    @RequestId() requestId: string,
  ) {
    return this.assets.create(dto, actor, requestId);
  }

  @Put(':id')
  @Roles('ADMIN')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAssetDto,
    @CurrentActor() actor: Actor,
    @RequestId() requestId: string,
  ) {
    return this.assets.update(id, dto, actor, requestId);
  }

  @Delete(':id')
  @Roles('ADMIN')
  @HttpCode(204)
  async deactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeactivateAssetDto,
    @CurrentActor() actor: Actor,
    @RequestId() requestId: string,
  ): Promise<void> {
    await this.assets.deactivate(id, dto.reason, actor, requestId);
  }
}
