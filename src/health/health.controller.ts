import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { InjectDataSource } from '@nestjs/typeorm';
import { SkipThrottle } from '@nestjs/throttler';
import type { Connection } from 'mongoose';
import { DataSource } from 'typeorm';
import { Public } from '../auth/auth.guard.js';
import { RedisService } from '../common/redis.module.js';

@Controller('health')
@SkipThrottle()
export class HealthController {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @InjectConnection() private readonly mongo: Connection,
    private readonly redis: RedisService,
  ) {}

  @Public() @Get()
  async check() {
    const ok = async (run: () => unknown) => {
      try {
        await run();
        return true;
      } catch {
        return false;
      }
    };
    const status = {
      postgres: await ok(() => this.db.query('select 1')),
      redis: await ok(() => this.redis.client.ping()),
      mongo: await ok(() => this.mongo.db!.admin().ping()),
    };
    if (!Object.values(status).every(Boolean)) throw new ServiceUnavailableException(status);
    return status;
  }
}
