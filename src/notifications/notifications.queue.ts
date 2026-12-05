import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';

export const QUEUE = 'notifications';
export type LessonJob = { logId: string };

@Injectable()
export class NotificationsQueue {
  constructor(@InjectQueue(QUEUE) private readonly queue: Queue<LessonJob>) {}

  async lessonLogged(logId: string): Promise<void> {
    await this.queue.add('lesson-logged', { logId }, {
      attempts: 5,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: 1000,
      removeOnFail: 5000,
    });
  }
}
