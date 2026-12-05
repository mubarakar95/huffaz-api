import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Job } from 'bullmq';
import { Repository } from 'typeorm';
import { readConfig } from '../config.js';
import { LessonLog, Notification, Student } from '../database/entities.js';
import { QUEUE } from './notifications.queue.js';
import type { LessonJob } from './notifications.queue.js';

/**
 * Runs in the worker process. Safe to retry: there is one notification per
 * lesson, and it is only sent while sent_at is empty (at-least-once delivery).
 */
@Processor(QUEUE)
export class NotificationsProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationsProcessor.name);

  constructor(
    @InjectRepository(LessonLog) private readonly logs: Repository<LessonLog>,
    @InjectRepository(Student) private readonly students: Repository<Student>,
    @InjectRepository(Notification) private readonly notifications: Repository<Notification>,
  ) {
    super();
  }

  async process(job: Job<LessonJob>): Promise<void> {
    const log = await this.logs.findOneBy({ id: job.data.logId });
    if (!log) return;
    const student = await this.students.findOneByOrFail({ id: log.studentId });
    if (!student.parentId) return;

    const message = `${student.name}: ${log.pages} page(s) of ${log.track} on ${log.day}.`;
    await this.notifications.createQueryBuilder().insert()
      .values({ institutionId: log.institutionId, userId: student.parentId, logId: log.id, message })
      .orIgnore()
      .execute();
    const notification = await this.notifications.findOneByOrFail({ logId: log.id });
    if (notification.sentAt) return;

    await this.send(notification);
    await this.notifications.update(notification.id, { sentAt: new Date() });
  }

  private async send(notification: Notification): Promise<void> {
    const url = readConfig().notifyWebhookUrl;
    if (!url) {
      // No channel configured: the saved notification is the delivery.
      this.logger.log(`Notification ${notification.id} saved (no webhook configured)`);
      return;
    }
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: notification.id, userId: notification.userId, message: notification.message }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Webhook answered ${response.status}`);
  }
}
