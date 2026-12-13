import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { recordCatalogChange } from '../common/catalog-history.js';
import { ProblemException } from '../common/problem.js';
import type { Actor } from '../common/request-context.js';
import { DATABASE, type Database } from '../db/database.module.js';
import { assetDocuments, assets, type DocumentRow } from '../db/schema.js';
import { versionConflict } from '../sites/sites.service.js';
import { DOCUMENT_STORAGE, type DocumentStorage } from './document-storage.js';

/** 8 MB: below the 10 MB payload limit of API Gateway, with room for the multipart envelope. */
export const MAX_DOCUMENT_BYTES = 8 * 1024 * 1024;

export const ALLOWED_TYPES: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'text/plain': 'txt',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
};

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff]);
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

/**
 * The type the browser declares is not proof (H08): a renamed executable arrives as
 * "application/pdf". The extension must match the declared type and the first bytes must be
 * those of that format (DOCX and XLSX are ZIP files with a word/ or xl/ folder; a TXT must
 * be UTF-8 text). Returns why the file does not match, or undefined when it does.
 */
export function contentMismatch(file: UploadedFile): string | undefined {
  const expected = ALLOWED_TYPES[file.mimetype];
  const ext = file.originalname.toLowerCase().split('.').pop() ?? '';
  const extOk = ext === expected || (expected === 'jpg' && ext === 'jpeg');
  if (!extOk) {
    return `La extensión .${ext} no corresponde a un archivo ${expected.toUpperCase()}.`;
  }
  const b = file.buffer;
  const head = (sig: Buffer) => b.subarray(0, sig.length).equals(sig);
  let ok: boolean;
  switch (expected) {
    case 'pdf':
      ok = b.subarray(0, 5).toString('latin1') === '%PDF-';
      break;
    case 'png':
      ok = head(PNG);
      break;
    case 'jpg':
      ok = head(JPEG);
      break;
    case 'docx':
      ok = head(ZIP) && b.includes('word/');
      break;
    case 'xlsx':
      ok = head(ZIP) && b.includes('xl/');
      break;
    case 'txt':
      ok = isUtf8Text(b);
      break;
    default:
      ok = false;
  }
  return ok
    ? undefined
    : `El archivo no tiene el formato de un ${expected.toUpperCase()}.`;
}

function isUtf8Text(b: Buffer): boolean {
  if (b.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(b);
    return true;
  } catch {
    return false;
  }
}

export interface UploadedFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export type DocumentView = Omit<DocumentRow, 'storageKey'>;

const view = ({ storageKey: _key, ...rest }: DocumentRow): DocumentView => rest;

/**
 * RF-09: technical documents of an asset. The file is stored first (S3) and then its
 * metadata; if storing fails the document is not created (503). An object left without
 * metadata (the database failed after the upload) is harmless and can be cleaned later.
 */
@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(DOCUMENT_STORAGE) private readonly storage: DocumentStorage,
  ) {}

  async list(
    assetId: string,
    includeInactive = false,
  ): Promise<DocumentView[]> {
    await this.requireAsset(assetId, false);
    const rows = await this.db
      .select()
      .from(assetDocuments)
      .where(
        includeInactive
          ? eq(assetDocuments.assetId, assetId)
          : and(
              eq(assetDocuments.assetId, assetId),
              eq(assetDocuments.isActive, true),
            ),
      )
      .orderBy(desc(assetDocuments.createdAt));
    return rows.map(view);
  }

  async get(assetId: string, docId: string): Promise<DocumentView> {
    return view(await this.find(assetId, docId));
  }

  async content(assetId: string, docId: string) {
    const doc = await this.find(assetId, docId);
    if (!doc.isActive)
      throw new ProblemException(404, 'El documento fue dado de baja');
    try {
      return { doc, body: await this.storage.get(doc.storageKey) };
    } catch (error) {
      this.logger.error(`Cannot read ${doc.storageKey}: ${String(error)}`);
      throw new ProblemException(
        503,
        'El almacenamiento de documentos no está disponible',
      );
    }
  }

  async upload(
    assetId: string,
    title: string,
    file: UploadedFile | undefined,
    actor: Actor,
    requestId: string,
  ): Promise<DocumentView> {
    if (!file) throw new ProblemException(400, 'Falta el archivo (campo file)');
    if (!ALLOWED_TYPES[file.mimetype]) {
      throw new ProblemException(
        422,
        'Tipo de archivo no permitido',
        'Se aceptan PDF, PNG, JPG, TXT, DOCX y XLSX',
      );
    }
    if (file.size > MAX_DOCUMENT_BYTES) {
      throw new ProblemException(422, 'El archivo supera los 8 MB');
    }
    const mismatch = contentMismatch(file);
    if (mismatch) {
      throw new ProblemException(
        422,
        'El contenido del archivo no corresponde a su tipo',
        mismatch,
      );
    }
    await this.requireAsset(assetId, true);
    const id = randomUUID();
    const safeName =
      file.originalname.replace(/[^\w.-]+/g, '_').slice(-120) || 'archivo';
    const storageKey = `documents/${assetId}/${id}-${safeName}`;
    try {
      await this.storage.put(storageKey, file.buffer, file.mimetype);
    } catch (error) {
      this.logger.error(`Upload failed for ${storageKey}: ${String(error)}`);
      throw new ProblemException(
        503,
        'No se pudo guardar el archivo',
        'El almacenamiento de documentos no está disponible. Intenta nuevamente.',
      );
    }
    const row = await this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(assetDocuments)
        .values({
          id,
          assetId,
          title,
          fileName: file.originalname.slice(0, 200),
          contentType: file.mimetype,
          sizeBytes: file.size,
          storageKey,
          uploadedBy: actor.id,
        })
        .returning();
      await recordCatalogChange(tx, {
        entity: 'DOCUMENT',
        entityId: id,
        operation: 'CREATE',
        changeData: { after: view(created) },
        actor,
        requestId,
      });
      return created;
    });
    return view(row);
  }

  async update(
    assetId: string,
    docId: string,
    title: string,
    version: number,
    actor: Actor,
    requestId: string,
  ): Promise<DocumentView> {
    const before = await this.find(assetId, docId);
    if (!before.isActive) {
      throw new ProblemException(404, 'El documento fue dado de baja');
    }
    const row = await this.db.transaction(async (tx) => {
      const [after] = await tx
        .update(assetDocuments)
        .set({ title, version: before.version + 1, updatedAt: new Date() })
        .where(
          and(
            eq(assetDocuments.id, docId),
            eq(assetDocuments.version, version),
          ),
        )
        .returning();
      if (!after) throw versionConflict('documento', version, before.version);
      await recordCatalogChange(tx, {
        entity: 'DOCUMENT',
        entityId: docId,
        operation: 'UPDATE',
        changeData: { before: { title: before.title }, after: { title } },
        actor,
        requestId,
      });
      return after;
    });
    return view(row);
  }

  async deactivate(
    assetId: string,
    docId: string,
    reason: string,
    actor: Actor,
    requestId: string,
  ): Promise<void> {
    await this.find(assetId, docId);
    await this.db.transaction(async (tx) => {
      const [after] = await tx
        .update(assetDocuments)
        .set({
          isActive: false,
          deactivationReason: reason,
          updatedAt: new Date(),
        })
        .where(
          and(eq(assetDocuments.id, docId), eq(assetDocuments.isActive, true)),
        )
        .returning();
      if (!after)
        throw new ProblemException(404, 'El documento ya fue dado de baja');
      await recordCatalogChange(tx, {
        entity: 'DOCUMENT',
        entityId: docId,
        operation: 'DEACTIVATE',
        changeData: { reason },
        actor,
        requestId,
      });
    });
  }

  private async find(assetId: string, docId: string): Promise<DocumentRow> {
    const [row] = await this.db
      .select()
      .from(assetDocuments)
      .where(
        and(eq(assetDocuments.id, docId), eq(assetDocuments.assetId, assetId)),
      );
    if (!row) throw new ProblemException(404, 'El documento no existe');
    return row;
  }

  private async requireAsset(assetId: string, mustBeActive: boolean) {
    const [asset] = await this.db
      .select()
      .from(assets)
      .where(eq(assets.id, assetId));
    if (!asset || (mustBeActive && !asset.isActive)) {
      throw new ProblemException(404, 'El activo no existe o fue dado de baja');
    }
  }
}
