import { Global, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import { readConfig, redisOptions } from '../config.js';

@Injectable()
export class RedisService implements OnModuleDestroy {
  // Fail fast rather than hang a request while Redis is away.
  readonly client = new Redis({ ...redisOptions(readConfig().redisUrl), maxRetriesPerRequest: 1 });

  async onModuleDestroy() {
    await this.client.quit();
  }
}

@Global()
@Module({ providers: [RedisService], exports: [RedisService] })
export class RedisModule {}
