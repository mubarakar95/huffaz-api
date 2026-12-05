import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

// Plain columns, no ORM relations: every query states its institution.
export const ROLES = ['admin', 'teacher', 'parent'] as const;
export type Role = (typeof ROLES)[number];
export const TRACKS = ['sabaq', 'sabqi', 'manzil'] as const;
export type Track = (typeof TRACKS)[number];

const number = { to: (v: number) => v, from: (v: string) => Number(v) };

@Entity('institutions')
export class Institution {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'text' }) name: string;
  @Column({ type: 'text', default: 'Asia/Dubai' }) timezone: string;
  @Column({ name: 'weekly_off_days', type: 'smallint', array: true, default: '{}' }) weeklyOffDays: number[];
  @Column({ name: 'goal_sabaq', type: 'numeric', transformer: number, default: 1 }) goalSabaq: number;
  @Column({ name: 'goal_sabqi', type: 'numeric', transformer: number, default: 10 }) goalSabqi: number;
  @Column({ name: 'goal_manzil', type: 'numeric', transformer: number, default: 20 }) goalManzil: number;
}

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'institution_id', type: 'uuid' }) institutionId: string;
  @Column({ type: 'text' }) email: string;
  @Column({ name: 'password_hash', type: 'text', select: false }) passwordHash: string;
  @Column({ type: 'text' }) name: string;
  @Column({ type: 'text' }) role: Role;
}

@Entity('students')
export class Student {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'institution_id', type: 'uuid' }) institutionId: string;
  @Column({ type: 'text' }) name: string;
  @Column({ name: 'teacher_id', type: 'uuid', nullable: true }) teacherId: string | null;
  @Column({ name: 'parent_id', type: 'uuid', nullable: true }) parentId: string | null;
}

@Entity('lesson_logs')
export class LessonLog {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'institution_id', type: 'uuid' }) institutionId: string;
  @Column({ name: 'student_id', type: 'uuid' }) studentId: string;
  @Column({ type: 'date' }) day: string;
  @Column({ type: 'text' }) track: Track;
  @Column({ type: 'numeric', transformer: number }) pages: number;
  @Column({ name: 'created_by', type: 'uuid' }) createdBy: string;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
}

@Entity('notifications')
export class Notification {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'institution_id', type: 'uuid' }) institutionId: string;
  @Column({ name: 'user_id', type: 'uuid' }) userId: string;
  @Column({ name: 'log_id', type: 'uuid' }) logId: string;
  @Column({ type: 'text' }) message: string;
  @Column({ name: 'sent_at', type: 'timestamptz', nullable: true }) sentAt: Date | null;
}

export const ENTITIES = [Institution, User, Student, LessonLog, Notification];
