import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import mongoose from 'mongoose';
import type { Model } from 'mongoose';
import type { AuthUser } from '../auth/auth.guard.js';

export type Activity = { institutionId: string; actorId: string; action: string; entityId: string; at: Date };

export const ActivitySchema = new mongoose.Schema<Activity>(
  {
    institutionId: { type: String, required: true },
    actorId: { type: String, required: true },
    action: { type: String, required: true },
    entityId: { type: String, required: true },
    at: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
ActivitySchema.index({ institutionId: 1, at: -1 });

/** An append-only record of who did what, kept in MongoDB beside the core data. */
@Injectable()
export class ActivityService {
  private readonly logger = new Logger(ActivityService.name);

  constructor(@InjectModel('Activity') private readonly model: Model<Activity>) {}

  async record(actor: AuthUser, action: string, entityId: string): Promise<void> {
    try {
      await this.model.create({ institutionId: actor.institutionId, actorId: actor.id, action, entityId });
    } catch (e) {
      this.logger.error(`Could not record ${action}: ${(e as Error).message}`);
    }
  }

  latest(institutionId: string) {
    return this.model.find({ institutionId }, { _id: 0 }).sort({ at: -1 }).limit(50).lean();
  }
}
