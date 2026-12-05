import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { databaseModule, EntitiesModule } from './database/database.module.js';
import { NotificationsProcessor } from './notifications/notifications.processor.js';
import { QUEUE } from './notifications/notifications.queue.js';
import { queueRoot } from './notifications/queue.module.js';

/** The notification service: no HTTP, only the queue and the database. */
@Module({
  imports: [databaseModule({ migrate: false }), EntitiesModule, queueRoot(), BullModule.registerQueue({ name: QUEUE })],
  providers: [NotificationsProcessor],
})
export class WorkerModule {}
