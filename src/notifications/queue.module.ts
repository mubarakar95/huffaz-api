import { BullModule } from '@nestjs/bullmq';
import { readConfig, redisOptions } from '../config.js';

export const queueRoot = () =>
  BullModule.forRootAsync({ useFactory: () => ({ connection: redisOptions(readConfig().redisUrl) }) });
