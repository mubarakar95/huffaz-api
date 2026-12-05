import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ActivityModule } from './activity/activity.module.js';
import { AuthController } from './auth/auth.controller.js';
import { AuthGuard } from './auth/auth.guard.js';
import { RedisModule } from './common/redis.module.js';
import { readConfig } from './config.js';
import { databaseModule, EntitiesModule } from './database/database.module.js';
import { HealthController } from './health/health.controller.js';
import { LiveGateway } from './live/live.gateway.js';
import { NotificationsQueue, QUEUE } from './notifications/notifications.queue.js';
import { queueRoot } from './notifications/queue.module.js';
import { StudentsController } from './students/students.controller.js';
import { StudentsService } from './students/students.service.js';
import { UsersController } from './users/users.controller.js';

@Module({
  imports: [
    databaseModule({ migrate: true }),
    EntitiesModule,
    MongooseModule.forRootAsync({ useFactory: () => ({ uri: readConfig().mongoUrl }) }),
    queueRoot(),
    BullModule.registerQueue({ name: QUEUE }),
    JwtModule.registerAsync({
      global: true,
      useFactory: () => ({ secret: readConfig().jwtSecret, signOptions: { expiresIn: '8h' } }),
    }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 300 }]),
    RedisModule,
    ActivityModule,
  ],
  controllers: [AuthController, UsersController, StudentsController, HealthController],
  providers: [
    StudentsService,
    LiveGateway,
    NotificationsQueue,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}
