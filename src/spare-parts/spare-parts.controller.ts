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
import { ReasonDto } from '../common/dto.js';
import {
  type Actor,
  CurrentActor,
  RequestId,
  Roles,
} from '../common/request-context.js';
import {
  CreateSparePartDto,
  ListSparePartsQuery,
  UpdateSparePartDto,
} from './spare-parts.dto.js';
import { SparePartsService } from './spare-parts.service.js';

/** RF-08. Managing parts is ADMIN only; technicians and auditors read them (section 4.3). */
@Controller('v1/spare-parts')
export class SparePartsController {
  constructor(private readonly parts: SparePartsService) {}

  @Get()
  @Roles('ADMIN', 'TECHNICIAN', 'AUDITOR')
  list(@Query() query: ListSparePartsQuery) {
    return this.parts.list(query);
  }

  @Get(':id')
  @Roles('ADMIN', 'TECHNICIAN', 'AUDITOR')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.parts.get(id);
  }

  @Post()
  @Roles('ADMIN')
  create(
    @Body() dto: CreateSparePartDto,
    @CurrentActor() actor: Actor,
    @RequestId() requestId: string,
  ) {
    return this.parts.create(dto, actor, requestId);
  }

  @Put(':id')
  @Roles('ADMIN')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSparePartDto,
    @CurrentActor() actor: Actor,
    @RequestId() requestId: string,
  ) {
    return this.parts.update(id, dto, actor, requestId);
  }

  @Delete(':id')
  @Roles('ADMIN')
  @HttpCode(204)
  async deactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
    @CurrentActor() actor: Actor,
    @RequestId() requestId: string,
  ): Promise<void> {
    await this.parts.deactivate(id, dto.reason, actor, requestId);
  }
}
