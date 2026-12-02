import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StorageProvider } from '@prisma/client';
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import { PrismaService } from '../prisma/prisma.service';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8MB

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly driver: 's3' | 'local';
  private readonly localBasePath: string;
  private readonly apiPublicUrl: string;
  private readonly s3Client: S3Client | null = null;
  private readonly s3Bucket: string;
  private readonly s3PublicUrl: string;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    this.driver =
      this.config.get<string>('STORAGE_DRIVER', 'local') === 's3' ? 's3' : 'local';
    this.localBasePath = path.resolve(
      process.cwd(),
      this.config.get<string>('LOCAL_STORAGE_PATH', './uploads'),
    );
    this.apiPublicUrl = this.config
      .get<string>('API_PUBLIC_URL', 'http://localhost:4000')
      .replace(/\/$/, '');
    this.s3Bucket = this.config.get<string>('S3_BUCKET', 'tunify-images');
    this.s3PublicUrl = this.config
      .get<string>('S3_PUBLIC_URL', '')
      .replace(/\/$/, '');

    fs.mkdirSync(this.localBasePath, { recursive: true });

    if (this.driver === 's3') {
      this.s3Client = new S3Client({
        region: this.config.get<string>('S3_REGION', 'us-east-1'),
        endpoint: this.config.get<string>('S3_ENDPOINT'),
        forcePathStyle:
          this.config.get<string>('S3_FORCE_PATH_STYLE', 'true') === 'true',
        credentials: {
          accessKeyId: this.config.get<string>('S3_ACCESS_KEY_ID', ''),
          secretAccessKey: this.config.get<string>('S3_SECRET_ACCESS_KEY', ''),
        },
      });
      this.logger.log(`Image storage configured with S3 driver (bucket: ${this.s3Bucket})`);
    } else {
      this.logger.log(`Image storage configured with LOCAL driver at ${this.localBasePath}`);
    }
  }

  validateImageFile(file: Express.Multer.File) {
    if (!file) throw new BadRequestException('File is required');
    if (!ALLOWED_IMAGE_MIMES.has(file.mimetype)) {
      throw new BadRequestException(
        `Unsupported image format: ${file.mimetype}. Allowed: JPEG, PNG, WebP, GIF`,
      );
    }
    if (file.size > MAX_IMAGE_BYTES) {
      throw new BadRequestException('Image file exceeds maximum size of 8MB');
    }
  }

  async uploadFile(params: {
    file: Express.Multer.File;
    folder: 'avatars' | 'playlists';
    kind: 'image';
    uploadedById?: string;
  }) {
    this.validateImageFile(params.file);

    const ext =
      path
        .extname(params.file.originalname || '')
        .toLowerCase()
        .replace(/[^.a-z0-9]/g, '') || '.jpg';
    const filename = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
    const key = `${params.folder}/${filename}`;

    let url: string;
    let provider: StorageProvider = StorageProvider.LOCAL;
    let bucket = 'local';

    if (this.driver === 's3' && this.s3Client) {
      try {
        await this.s3Client.send(
          new PutObjectCommand({
            Bucket: this.s3Bucket,
            Key: key,
            Body: params.file.buffer,
            ContentType: params.file.mimetype,
          }),
        );
        provider = StorageProvider.S3;
        bucket = this.s3Bucket;
        url = this.s3PublicUrl
          ? `${this.s3PublicUrl}/${key}`
          : `${this.apiPublicUrl}/api/storage/file/${key}`;
      } catch (err) {
        this.logger.warn(
          `S3 upload failed (${(err as Error).message}), falling back to local storage`,
        );
        url = await this.writeLocal(key, params.file.buffer);
      }
    } else {
      url = await this.writeLocal(key, params.file.buffer);
    }

    const asset = await this.prisma.storageAsset.create({
      data: {
        key,
        bucket,
        provider,
        mimeType: params.file.mimetype,
        sizeBytes: params.file.size,
        originalName: params.file.originalname.slice(0, 200),
        url,
        uploadedById: params.uploadedById ?? null,
      },
    });

    return asset;
  }

  private async writeLocal(key: string, buffer: Buffer): Promise<string> {
    const destPath = this.resolveSafeLocalPath(key);
    await fs.promises.mkdir(path.dirname(destPath), { recursive: true });
    await fs.promises.writeFile(destPath, buffer);
    return `${this.apiPublicUrl}/api/storage/file/${key}`;
  }

  resolveSafeLocalPath(key: string): string {
    const normalized = key.replace(/\\/g, '/').replace(/^\/+/, '');
    if (normalized.includes('..')) {
      throw new BadRequestException('Invalid storage key');
    }
    const resolved = path.resolve(this.localBasePath, normalized);
    if (!resolved.startsWith(this.localBasePath)) {
      throw new BadRequestException('Invalid storage path');
    }
    return resolved;
  }

  async getLocalFileMeta(key: string) {
    const filePath = this.resolveSafeLocalPath(key);
    if (!fs.existsSync(filePath)) {
      throw new NotFoundException('Image file not found');
    }
    const stat = await fs.promises.stat(filePath);
    const asset = await this.prisma.storageAsset.findUnique({ where: { key } });
    const ext = path.extname(filePath).toLowerCase();
    const fallbackMime =
      ext === '.png'
        ? 'image/png'
        : ext === '.webp'
          ? 'image/webp'
          : ext === '.gif'
            ? 'image/gif'
            : 'image/jpeg';

    return {
      filePath,
      size: stat.size,
      mimeType: asset?.mimeType || fallbackMime,
    };
  }

  async getS3Object(key: string) {
    if (!this.s3Client) {
      throw new NotFoundException('S3 storage not configured');
    }
    return this.s3Client.send(
      new GetObjectCommand({ Bucket: this.s3Bucket, Key: key }),
    );
  }

  async deleteAsset(key: string) {
    const asset = await this.prisma.storageAsset.findUnique({ where: { key } });
    if (!asset) return;

    if (asset.provider === StorageProvider.S3 && this.s3Client) {
      await this.s3Client
        .send(new DeleteObjectCommand({ Bucket: asset.bucket, Key: key }))
        .catch(() => {});
    } else {
      const filePath = this.resolveSafeLocalPath(key);
      if (fs.existsSync(filePath)) {
        await fs.promises.unlink(filePath).catch(() => {});
      }
    }

    await this.prisma.storageAsset.delete({ where: { id: asset.id } });
  }
}
