// Runs a command against throwaway PostgreSQL, Redis and MongoDB servers, so no
// Docker is needed. Usage: node scripts/with-services.mjs npm run test:e2e
// Needs PostgreSQL's tools and redis-server on the PATH. Everything is removed afterwards.
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';

const [command, ...args] = process.argv.slice(2);
if (!command) throw new Error('Give a command to run');

const freePort = () =>
  new Promise((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

const dir = mkdtempSync(join(tmpdir(), 'huffaz-api-'));
const env = { ...process.env, LC_ALL: 'C' };
const pgBin = execFileSync('pg_config', ['--bindir']).toString().trim();
const [pgPort, redisPort] = [await freePort(), await freePort()];
const data = join(dir, 'pg');
let redis;
let mongo;
let code = 1;
try {
  execFileSync(`${pgBin}/initdb`, ['-D', data, '-U', 'postgres', '--auth=trust'], { env, stdio: 'ignore' });
  execFileSync(
    `${pgBin}/pg_ctl`,
    ['-D', data, '-l', join(dir, 'pg.log'), '-o', `-p ${pgPort} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`, '-w', 'start'],
    { env, stdio: 'ignore' },
  );
  redis = spawn('redis-server', ['--port', String(redisPort), '--bind', '127.0.0.1', '--save', '', '--dir', dir], { stdio: 'ignore' });
  mongo = await MongoMemoryServer.create();

  const child = spawn(command, args, {
    stdio: 'inherit',
    env: {
      ...process.env,
      DATABASE_URL: `postgres://postgres@127.0.0.1:${pgPort}/postgres`,
      REDIS_URL: `redis://127.0.0.1:${redisPort}`,
      MONGO_URL: `${mongo.getUri()}huffaz`,
      JWT_SECRET: process.env.JWT_SECRET ?? randomBytes(32).toString('hex'),
    },
  });
  code = await new Promise((resolve) => child.on('exit', (status) => resolve(status ?? 1)));
} finally {
  await mongo?.stop();
  redis?.kill();
  try {
    execFileSync(`${pgBin}/pg_ctl`, ['-D', data, '-m', 'immediate', 'stop'], { env, stdio: 'ignore' });
  } catch {
    // It never started.
  }
  rmSync(dir, { recursive: true, force: true });
}
process.exit(code);
