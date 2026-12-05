import { Controller, Get, Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CurrentUser, Roles } from '../auth/auth.guard.js';
import type { AuthUser } from '../auth/auth.guard.js';
import { ActivitySchema, ActivityService } from './activity.service.js';

@Controller('activity')
@Roles('admin')
export class ActivityController {
  constructor(private readonly activity: ActivityService) {}

  @Get()
  latest(@CurrentUser() user: AuthUser) {
    return this.activity.latest(user.institutionId);
  }
}

@Global()
@Module({
  imports: [MongooseModule.forFeature([{ name: 'Activity', schema: ActivitySchema }])],
  controllers: [ActivityController],
  providers: [ActivityService],
  exports: [ActivityService],
})
export class ActivityModule {}
