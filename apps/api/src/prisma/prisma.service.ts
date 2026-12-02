import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

const MAX_CONNECT_ATTEMPTS = 5;
const BASE_RETRY_DELAY_MS = 1500;

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({
      log: process.env.NODE_ENV === 'production' ? ['error', 'warn'] : ['error', 'warn'],
    });
  }

  private getSafeDbHost(): string {
    const raw = process.env.DATABASE_URL;
    if (!raw) return 'not-configured';
    try {
      const parsed = new URL(raw);
      return `${parsed.hostname}:${parsed.port || '5432'}${parsed.pathname}`;
    } catch {
      return 'configured';
    }
  }

  async onModuleInit() {
    if (!process.env.DATABASE_URL) {
      throw new Error('DATABASE_URL environment variable is not set');
    }

    const target = this.getSafeDbHost();

    for (let attempt = 1; attempt <= MAX_CONNECT_ATTEMPTS; attempt++) {
      try {
        await this.$connect();
        await this.$queryRaw`SELECT 1`;
        this.logger.log(`Connected to PostgreSQL (${target})`);
        return;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown database error';
        this.logger.error(
          `PostgreSQL connection attempt ${attempt}/${MAX_CONNECT_ATTEMPTS} failed (${target}): ${message}`,
        );
        if (attempt === MAX_CONNECT_ATTEMPTS) {
          throw err;
        }
        const delayMs = BASE_RETRY_DELAY_MS * attempt;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  async isHealthy(): Promise<boolean> {
    try {
      await this.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
    this.logger.log('Disconnected from PostgreSQL');
  }
}
