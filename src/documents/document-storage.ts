import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Logger } from '@nestjs/common';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

/** Where document files live. Metadata stays in PostgreSQL (asset_documents). */
export interface DocumentStorage {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
}

export const DOCUMENT_STORAGE = Symbol('DOCUMENT_STORAGE');

/** Private S3 bucket; credentials come from the instance role (no keys in the code or .env). */
export class S3DocumentStorage implements DocumentStorage {
  private readonly s3 = new S3Client({});
  constructor(private readonly bucket: string) {}

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        ServerSideEncryption: 'AES256',
      }),
    );
  }

  async get(key: string): Promise<Buffer> {
    const result = await this.s3.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
    );
    return Buffer.from(await result.Body!.transformToByteArray());
  }
}

/** Local folder for development and the local Docker environment. */
export class LocalDocumentStorage implements DocumentStorage {
  constructor(private readonly root: string) {}

  private path(key: string): string {
    const full = resolve(this.root, key);
    if (!full.startsWith(resolve(this.root))) {
      throw new Error('Invalid storage key');
    }
    return full;
  }

  async put(key: string, body: Buffer): Promise<void> {
    const file = this.path(key);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, body);
  }

  get(key: string): Promise<Buffer> {
    return readFile(this.path(key));
  }
}

/** In-memory storage for tests. */
export class MemoryDocumentStorage implements DocumentStorage {
  readonly files = new Map<string, Buffer>();
  failNextPut = false;

  put(key: string, body: Buffer): Promise<void> {
    if (this.failNextPut) {
      this.failNextPut = false;
      return Promise.reject(new Error('storage unavailable'));
    }
    this.files.set(key, body);
    return Promise.resolve();
  }

  get(key: string): Promise<Buffer> {
    const file = this.files.get(key);
    return file ? Promise.resolve(file) : Promise.reject(new Error('missing'));
  }
}

/** DOCUMENTS_BUCKET set → S3; otherwise a local folder (DOCUMENTS_DIR, default ./data/documents). */
export function documentStorageFromEnv(): DocumentStorage {
  const bucket = process.env.DOCUMENTS_BUCKET;
  const logger = new Logger('DocumentStorage');
  if (bucket) {
    logger.log(`Documents in s3://${bucket}`);
    return new S3DocumentStorage(bucket);
  }
  const dir =
    process.env.DOCUMENTS_DIR ?? join(process.cwd(), 'data', 'documents');
  logger.log(`Documents in local folder ${dir}`);
  return new LocalDocumentStorage(dir);
}
