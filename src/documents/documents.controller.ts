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
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Transform } from 'class-transformer';
import { IsInt, IsString, Length, Min } from 'class-validator';
import type { Response } from 'express';
import { ReasonDto, trim } from '../common/dto.js';
import {
  type Actor,
  CurrentActor,
  RequestId,
  Roles,
} from '../common/request-context.js';
import {
  DocumentsService,
  MAX_DOCUMENT_BYTES,
  type UploadedFile as File,
} from './documents.service.js';

class UploadDocumentDto {
  @Transform(trim)
  @IsString()
  @Length(1, 150)
  title!: string;
}

class UpdateDocumentDto extends UploadDocumentDto {
  @IsInt()
  @Min(1)
  version!: number;
}

/** RF-09. Upload, edit and deactivate: ADMIN. Read and download: every role (section 4.3). */
@Controller('v1/assets/:assetId/documents')
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get()
  @Roles('ADMIN', 'TECHNICIAN', 'AUDITOR')
  list(
    @Param('assetId', ParseUUIDPipe) assetId: string,
    @Query('includeInactive') includeInactive?: string,
  ) {
    return this.documents.list(assetId, includeInactive === 'true');
  }

  @Get(':docId')
  @Roles('ADMIN', 'TECHNICIAN', 'AUDITOR')
  get(
    @Param('assetId', ParseUUIDPipe) assetId: string,
    @Param('docId', ParseUUIDPipe) docId: string,
  ) {
    return this.documents.get(assetId, docId);
  }

  @Get(':docId/content')
  @Roles('ADMIN', 'TECHNICIAN', 'AUDITOR')
  async download(
    @Param('assetId', ParseUUIDPipe) assetId: string,
    @Param('docId', ParseUUIDPipe) docId: string,
    @Res() res: Response,
  ): Promise<void> {
    const { doc, body } = await this.documents.content(assetId, docId);
    res.setHeader('Content-Type', doc.contentType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(doc.fileName)}`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(body);
  }

  @Post()
  @Roles('ADMIN')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_DOCUMENT_BYTES + 1, files: 1 },
    }),
  )
  upload(
    @Param('assetId', ParseUUIDPipe) assetId: string,
    @Body() dto: UploadDocumentDto,
    @UploadedFile() file: File | undefined,
    @CurrentActor() actor: Actor,
    @RequestId() requestId: string,
  ) {
    return this.documents.upload(assetId, dto.title, file, actor, requestId);
  }

  @Put(':docId')
  @Roles('ADMIN')
  update(
    @Param('assetId', ParseUUIDPipe) assetId: string,
    @Param('docId', ParseUUIDPipe) docId: string,
    @Body() dto: UpdateDocumentDto,
    @CurrentActor() actor: Actor,
    @RequestId() requestId: string,
  ) {
    return this.documents.update(
      assetId,
      docId,
      dto.title,
      dto.version,
      actor,
      requestId,
    );
  }

  @Delete(':docId')
  @Roles('ADMIN')
  @HttpCode(204)
  async deactivate(
    @Param('assetId', ParseUUIDPipe) assetId: string,
    @Param('docId', ParseUUIDPipe) docId: string,
    @Body() dto: ReasonDto,
    @CurrentActor() actor: Actor,
    @RequestId() requestId: string,
  ): Promise<void> {
    await this.documents.deactivate(
      assetId,
      docId,
      dto.reason,
      actor,
      requestId,
    );
  }
}
