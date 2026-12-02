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

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'audio/wav',
  'audio/x-wav',
  'audio/flac',
  'audio/aac',
  'audio/mp4',
  'audio/webm',
]);

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const MAX_AUDIO_BYTES = 50 * 1024 * 1024; // 50MB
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
    this.driver = (this.config.get<string>('STORAGE_DRIVER', 'local') === 's3'
      ? 's3'
      : 'local');
    this.localBasePath = path.resolve(
      process.cwd(),
      this.config.get<string>('LOCAL_STORAGE_PATH', './uploads'),
    );
    this.apiPublicUrl = this.config
      .get<string>('API_PUBLIC_URL', 'http://localhost:4000')
      .replace(/\/$/, '');
    this.s3Bucket = this.config.get<string>('S3_BUCKET', 'sonora-media');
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
      this.logger.log(`Storage configured with S3 driver (bucket: ${this.s3Bucket})`);
    } else {
      this.logger.log(`Storage configured with LOCAL fallback at ${this.localBasePath}`);
    }
  }

  validateFile(file: Express.Multer.File, kind: 'audio' | 'image') {
    if (!file) throw new BadRequestException('File is required');

    if (kind === 'audio') {
      if (!ALLOWED_AUDIO_MIMES.has(file.mimetype)) {
        throw new BadRequestException(
          `Unsupported audio format: ${file.mimetype}. Allowed: MP3, OGG, WAV, FLAC, AAC, MP4, WebM`,
        );
      }
      if (file.size > MAX_AUDIO_BYTES) {
        throw new BadRequestException('Audio file exceeds maximum size of 50MB');
      }
    } else {
      if (!ALLOWED_IMAGE_MIMES.has(file.mimetype)) {
        throw new BadRequestException(
          `Unsupported image format: ${file.mimetype}. Allowed: JPEG, PNG, WebP, GIF`,
        );
      }
      if (file.size > MAX_IMAGE_BYTES) {
        throw new BadRequestException('Image file exceeds maximum size of 8MB');
      }
    }
  }

  async uploadFile(params: {
    file: Express.Multer.File;
    folder: 'audio' | 'covers' | 'avatars' | 'playlists';
    kind: 'audio' | 'image';
    uploadedById?: string;
  }) {
    this.validateFile(params.file, params.kind);

    const ext = path
      .extname(params.file.originalname || '')
      .toLowerCase()
      .replace(/[^.a-z0-9]/g, '') || (params.kind === 'audio' ? '.mp3' : '.jpg');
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
          : `${this.apiPublicUrl}/api/storage/object/${key}`;
      } catch (err) {
        this.logger.warn(
          `S3 upload failed (${(err as Error).message}), falling back to local storage`,
        );
        url = await this.writeLocal(key, params.file.buffer, params.kind);
      }
    } else {
      url = await this.writeLocal(key, params.file.buffer, params.kind);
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

  private async writeLocal(
    key: string,
    buffer: Buffer,
    kind: 'audio' | 'image',
  ): Promise<string> {
    const destPath = this.resolveSafeLocalPath(key);
    await fs.promises.mkdir(path.dirname(destPath), { recursive: true });
    await fs.promises.writeFile(destPath, buffer);
    if (kind === 'audio') {
      return `${this.apiPublicUrl}/api/storage/stream/${key}`;
    }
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
      throw new NotFoundException('Media file not found');
    }
    const stat = await fs.promises.stat(filePath);
    const asset = await this.prisma.storageAsset.findUnique({ where: { key } });
    const ext = path.extname(filePath).toLowerCase();
    const fallbackMime =
      ext === '.mp3'
        ? 'audio/mpeg'
        : ext === '.wav'
          ? 'audio/wav'
          : ext === '.ogg'
            ? 'audio/ogg'
            : ext === '.png'
              ? 'image/png'
              : ext === '.webp'
                ? 'image/webp'
                : ext === '.jpg' || ext === '.jpeg'
                  ? 'image/jpeg'
                  : 'application/octet-stream';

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
