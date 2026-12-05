import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, Repository } from 'typeorm';
import type { FindOptionsWhere } from 'typeorm';
import { ActivityService } from '../activity/activity.service.js';
import type { AuthUser } from '../auth/auth.guard.js';
import { addDays, todayIn } from '../common/dates.js';
import { RedisService } from '../common/redis.module.js';
import { Institution, LessonLog, Student, User } from '../database/entities.js';
import type { Track } from '../database/entities.js';
import { LiveGateway } from '../live/live.gateway.js';
import { NotificationsQueue } from '../notifications/notifications.queue.js';
import { summarise } from './summary.js';
import type { Summary } from './summary.js';

const summaryKey = (studentId: string, today: string) => `summary:${studentId}:${today}`;

@Injectable()
export class StudentsService {
  private readonly logger = new Logger(StudentsService.name);

  constructor(
    @InjectRepository(Student) private readonly students: Repository<Student>,
    @InjectRepository(LessonLog) private readonly logs: Repository<LessonLog>,
    @InjectRepository(Institution) private readonly institutions: Repository<Institution>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly redis: RedisService,
    private readonly activity: ActivityService,
    private readonly notifications: NotificationsQueue,
    private readonly live: LiveGateway,
  ) {}

  /** The one place that decides which students a person may see. */
  private scope(user: AuthUser): FindOptionsWhere<Student> {
    const base = { institutionId: user.institutionId };
    if (user.role === 'teacher') return { ...base, teacherId: user.id };
    if (user.role === 'parent') return { ...base, parentId: user.id };
    return base;
  }

  list(user: AuthUser) {
    return this.students.find({ where: this.scope(user), order: { name: 'ASC' } });
  }

  /** Someone else's student looks the same as no student at all. */
  async get(user: AuthUser, id: string): Promise<Student> {
    const student = await this.students.findOneBy({ ...this.scope(user), id });
    if (!student) throw new NotFoundException('Student not found');
    return student;
  }

  async create(actor: AuthUser, input: { name: string; teacherId?: string; parentId?: string }) {
    for (const [id, role] of [[input.teacherId, 'teacher'], [input.parentId, 'parent']] as const) {
      if (id && !(await this.users.existsBy({ id, role, institutionId: actor.institutionId }))) {
        throw new BadRequestException(`That ${role} is not in your institution`);
      }
    }
    const student = await this.students.save(
      this.students.create({
        institutionId: actor.institutionId,
        name: input.name,
        teacherId: input.teacherId ?? null,
        parentId: input.parentId ?? null,
      }),
    );
    await this.activity.record(actor, 'student.created', student.id);
    return student;
  }

  async logLesson(actor: AuthUser, studentId: string, input: { track: Track; pages: number; day?: string }) {
    const student = await this.get(actor, studentId);
    const institution = await this.institutions.findOneByOrFail({ id: actor.institutionId });
    const today = todayIn(institution.timezone);
    const day = input.day ?? today;
    if (day > today) throw new BadRequestException('A lesson cannot be logged in the future');

    const log = await this.logs.save(
      this.logs.create({
        institutionId: actor.institutionId, studentId, day, track: input.track, pages: input.pages, createdBy: actor.id,
      }),
    );

    // The lesson is saved. A failure in what follows is reported, not returned.
    await this.attempt('clear cache', () => this.redis.client.del(summaryKey(studentId, today)));
    await this.activity.record(actor, 'lesson.logged', log.id);
    if (student.parentId) await this.attempt('queue notification', () => this.notifications.lessonLogged(log.id));
    this.live.lessonLogged(student, { studentId, day, track: log.track, pages: log.pages });
    return log;
  }

  async recent(user: AuthUser, studentId: string) {
    await this.get(user, studentId);
    return this.logs.find({ where: { studentId }, order: { day: 'DESC', createdAt: 'DESC' }, take: 100 });
  }

  async summary(user: AuthUser, studentId: string): Promise<Summary & { cached: boolean }> {
    await this.get(user, studentId);
    const institution = await this.institutions.findOneByOrFail({ id: user.institutionId });
    const today = todayIn(institution.timezone);
    const key = summaryKey(studentId, today);

    const hit = await this.attempt('read cache', () => this.redis.client.get(key));
    if (hit) return { ...(JSON.parse(hit) as Summary), cached: true };

    const logs = await this.logs.findBy({ studentId, day: Between(addDays(today, -365), today) });
    const goals = { sabaq: institution.goalSabaq, sabqi: institution.goalSabqi, manzil: institution.goalManzil };
    const summary = summarise(logs, goals, institution.weeklyOffDays, today);
    await this.attempt('write cache', () => this.redis.client.set(key, JSON.stringify(summary), 'EX', 60));
    return { ...summary, cached: false };
  }

  private async attempt<T>(what: string, run: () => Promise<T>): Promise<T | undefined> {
    try {
      return await run();
    } catch (e) {
      this.logger.error(`Could not ${what}: ${(e as Error).message}`);
      return undefined;
    }
  }
}
