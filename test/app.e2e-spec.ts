// The whole service against real PostgreSQL, Redis and MongoDB, with the
// notification worker in the same process and a local stand-in webhook.
import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configure } from '../src/setup.js';
import { WorkerModule } from '../src/worker.module.js';

const run = Date.now();
const password = 'test-only-password';
const email = (who: string) => `${who}-${run}@example.com`;

let app: NestExpressApplication;
let worker: INestApplicationContext;
let hook: Server;
let url: string;
const delivered: { message: string }[] = [];
let hookCalls = 0;

const tokens: Record<string, string> = {};
const ids: Record<string, string> = {};

const http = () => request(app.getHttpServer());
const as = (who: string) => ({
  get: (path: string) => http().get(path).set('authorization', `Bearer ${tokens[who]}`),
  post: (path: string, body: object) => http().post(path).set('authorization', `Bearer ${tokens[who]}`).send(body),
});
const until = async (check: () => boolean | Promise<boolean>, ms = 10_000) => {
  for (const end = Date.now() + ms; !(await check()); ) {
    if (Date.now() > end) throw new Error('Timed out');
    await new Promise((r) => setTimeout(r, 100));
  }
};

beforeAll(async () => {
  // The first call fails, so delivery only works if the job is retried.
  hook = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      if (++hookCalls === 1) return void res.writeHead(500).end();
      delivered.push(JSON.parse(body));
      res.writeHead(200).end();
    });
  });
  await new Promise<void>((r) => hook.listen(0, '127.0.0.1', r));
  process.env.NOTIFY_WEBHOOK_URL = `http://127.0.0.1:${(hook.address() as AddressInfo).port}`;
  process.env.AUTH_RATE_LIMIT = '30';

  app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: false });
  configure(app);
  await app.listen(0, '127.0.0.1');
  url = await app.getUrl();
  worker = await NestFactory.createApplicationContext(WorkerModule, { logger: false });

  for (const who of ['adminA', 'adminB']) {
    const res = await http().post('/auth/register')
      .send({ institutionName: `Institution ${who}`, name: who, email: email(who), password })
      .expect(201);
    tokens[who] = res.body.token;
  }
  for (const [who, role] of [['teacher', 'teacher'], ['teacher2', 'teacher'], ['parent', 'parent'], ['parent2', 'parent']]) {
    ids[who!] = (await as('adminA').post('/users', { name: who, email: email(who!), password, role }).expect(201)).body.id;
    tokens[who!] = (await http().post('/auth/login').send({ email: email(who!), password }).expect(200)).body.token;
  }
  ids.student = (
    await as('adminA').post('/students', { name: 'Sample Student', teacherId: ids.teacher, parentId: ids.parent }).expect(201)
  ).body.id;
});

afterAll(async () => {
  await worker?.close();
  await app?.close();
  hook?.close();
});

describe('sign-in and validation', () => {
  it('needs a valid token', async () => {
    await http().get('/students').expect(401);
    await http().get('/students').set('authorization', 'Bearer not-a-token').expect(401);
  });

  it('rejects a wrong password, a repeated email and unknown fields', async () => {
    await http().post('/auth/login').send({ email: email('adminA'), password: 'wrong-password' }).expect(401);
    await http().post('/auth/register')
      .send({ institutionName: 'x', name: 'x', email: email('adminA'), password }).expect(409);
    await as('adminA').post('/students', { name: 'x', institutionId: ids.student }).expect(400);
  });
});

describe('roles and tenancy', () => {
  it('keeps admin actions for admins and logging for staff', async () => {
    await as('teacher').post('/users', { name: 'x', email: email('x'), password, role: 'teacher' }).expect(403);
    await as('teacher').get('/activity').expect(403);
    await as('parent').post(`/students/${ids.student}/logs`, { track: 'sabaq', pages: 1 }).expect(403);
  });

  it('shows a student only to their own teacher, parent and institution', async () => {
    for (const who of ['adminA', 'teacher', 'parent']) expect((await as(who).get('/students')).body).toHaveLength(1);
    for (const who of ['adminB', 'teacher2', 'parent2']) {
      expect((await as(who).get('/students')).body).toHaveLength(0);
      await as(who).get(`/students/${ids.student}/summary`).expect(404);
      await as(who).get(`/students/${ids.student}/logs`).expect(404);
    }
    await as('teacher2').post(`/students/${ids.student}/logs`, { track: 'sabaq', pages: 1 }).expect(404);
  });

  it('does not let another institution borrow a teacher', async () => {
    await as('adminB').post('/students', { name: 'x', teacherId: ids.teacher }).expect(400);
  });
});

describe('lessons', () => {
  const socket = (who: string) => {
    const s = io(`${url}/live`, { auth: { token: tokens[who] }, transports: ['websocket'], reconnection: false });
    const events: { track: string }[] = [];
    s.on('lesson.logged', (e) => events.push(e));
    const ready = new Promise<void>((resolve, reject) => {
      s.on('connect', () => resolve());
      s.on('connect_error', reject);
    });
    return { s: s as Socket, events, ready };
  };

  it('refuses a socket without a valid token', async () => {
    tokens.nobody = 'bad';
    const { s, ready } = socket('nobody');
    await expect(ready).rejects.toThrow('unauthorised');
    s.close();
  });

  it('updates the summary, tells the right sockets and notifies the parent', async () => {
    const path = `/students/${ids.student}`;
    expect((await as('parent').get(`${path}/summary`)).body).toMatchObject({ streak: 0, cached: false });
    expect((await as('parent').get(`${path}/summary`)).body.cached).toBe(true);

    const listeners = ['parent', 'adminA', 'parent2', 'adminB'].map(socket);
    await Promise.all(listeners.map((l) => l.ready));

    await as('teacher').post(`${path}/logs`, { track: 'sabaq', pages: 1 }).expect(201);

    const [parent, admin, otherParent, otherAdmin] = listeners;
    await until(() => parent!.events.length === 1 && admin!.events.length === 1);
    await new Promise((r) => setTimeout(r, 300));
    expect(otherParent!.events).toHaveLength(0);
    expect(otherAdmin!.events).toHaveLength(0);
    listeners.forEach((l) => l.s.close());

    expect((await as('parent').get(`${path}/summary`)).body).toMatchObject({ cached: false, today: { sabaq: 1 } });

    await until(() => delivered.length === 1);
    expect(hookCalls).toBe(2);
    expect(delivered[0]!.message).toContain('Sample Student: 1 page(s) of sabaq');
    const db = app.get(DataSource);
    await until(async () => {
      const rows = await db.query('select sent_at from notifications where user_id = $1', [ids.parent]);
      return rows.length === 1 && rows[0].sent_at !== null;
    });
  });

  it('counts the day once all three goals are met', async () => {
    const path = `/students/${ids.student}`;
    await as('teacher').post(`${path}/logs`, { track: 'sabqi', pages: 10 }).expect(201);
    await as('teacher').post(`${path}/logs`, { track: 'manzil', pages: 20 }).expect(201);
    expect((await as('parent').get(`${path}/summary`)).body).toMatchObject({ metToday: true, streak: 1 });
    expect((await as('parent').get(`${path}/logs`)).body).toHaveLength(3);
  });

  it('rejects future dates, impossible dates and silly page counts', async () => {
    const path = `/students/${ids.student}/logs`;
    for (const body of [
      { track: 'sabaq', pages: 1, day: '2999-01-01' },
      { track: 'sabaq', pages: 1, day: '2026-02-31' },
      { track: 'sabaq', pages: 0 },
      { track: 'other', pages: 1 },
    ]) await as('teacher').post(path, body).expect(400);
  });
});

describe('operations', () => {
  it('keeps each institution to its own activity record', async () => {
    const a = (await as('adminA').get('/activity').expect(200)).body as { action: string }[];
    expect(a.filter((e) => e.action === 'lesson.logged')).toHaveLength(3);
    expect((await as('adminB').get('/activity')).body).toEqual([]);
  });

  it('reports healthy and serves the dashboard', async () => {
    await http().get('/health').expect(200, { postgres: true, redis: true, mongo: true });
    await http().get('/dashboard.html').expect(200);
  });

  it('limits repeated sign-in attempts', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 35; i++) {
      statuses.push((await http().post('/auth/login').send({ email: email('nobody'), password })).status);
    }
    expect(statuses).toContain(429);
  });
});
