import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { Internal } from '../common/request-context.js';
import { AssetsService } from '../assets/assets.service.js';

/**
 * Service-to-service API. Maintenance validates the asset when a ticket, work log or
 * preventive plan is created, and keeps a copy of its code and name (section 7.2).
 */
@Controller('internal/v1')
export class InternalController {
  constructor(private readonly assets: AssetsService) {}

  @Get('assets/:id')
  @Internal()
  async asset(@Param('id', ParseUUIDPipe) id: string) {
    const asset = await this.assets.get(id);
    return {
      id: asset.id,
      assetCode: asset.assetCode,
      name: asset.name,
      status: asset.status,
      isActive: asset.isActive,
    };
  }
}
