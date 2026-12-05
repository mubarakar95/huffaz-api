import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Init1796515200000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      create table institutions (
        id uuid primary key default gen_random_uuid(),
        name text not null check (char_length(name) between 1 and 120),
        timezone text not null default 'Asia/Dubai',
        weekly_off_days smallint[] not null default '{}',
        goal_sabaq numeric(5,2) not null default 1 check (goal_sabaq >= 0),
        goal_sabqi numeric(5,2) not null default 10 check (goal_sabqi >= 0),
        goal_manzil numeric(5,2) not null default 20 check (goal_manzil >= 0)
      );
      create table users (
        id uuid primary key default gen_random_uuid(),
        institution_id uuid not null references institutions on delete cascade,
        email text not null unique check (email = lower(email)),
        password_hash text not null,
        name text not null check (char_length(name) between 1 and 120),
        role text not null check (role in ('admin','teacher','parent')),
        unique (id, institution_id)
      );
      -- Composite keys stop rows being linked across institutions.
      create table students (
        id uuid primary key default gen_random_uuid(),
        institution_id uuid not null references institutions on delete cascade,
        name text not null check (char_length(name) between 1 and 120),
        teacher_id uuid,
        parent_id uuid,
        unique (id, institution_id),
        foreign key (teacher_id, institution_id) references users (id, institution_id),
        foreign key (parent_id, institution_id) references users (id, institution_id)
      );
      create table lesson_logs (
        id uuid primary key default gen_random_uuid(),
        institution_id uuid not null,
        student_id uuid not null,
        day date not null,
        track text not null check (track in ('sabaq','sabqi','manzil')),
        pages numeric(5,2) not null check (pages > 0 and pages <= 604),
        created_by uuid not null references users,
        created_at timestamptz not null default now(),
        foreign key (student_id, institution_id) references students (id, institution_id) on delete cascade
      );
      create index lesson_logs_student_day on lesson_logs (student_id, day);
      create table notifications (
        id uuid primary key default gen_random_uuid(),
        institution_id uuid not null references institutions on delete cascade,
        user_id uuid not null references users on delete cascade,
        log_id uuid not null unique references lesson_logs on delete cascade,
        message text not null,
        sent_at timestamptz
      );
      -- On Supabase, public tables are reachable through its own REST API.
      -- Row-level security with no policies shuts that door; this service
      -- connects as the owner and checks access itself.
      alter table institutions enable row level security;
      alter table users enable row level security;
      alter table students enable row level security;
      alter table lesson_logs enable row level security;
      alter table notifications enable row level security;
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('drop table notifications, lesson_logs, students, users, institutions');
  }
}
