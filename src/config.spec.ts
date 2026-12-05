import { readConfig, redisOptions } from './config.js';

const env = { DATABASE_URL: 'postgres://x', MONGO_URL: 'mongodb://x', REDIS_URL: 'redis://x', JWT_SECRET: 'a'.repeat(32) };

it('refuses to start without a long enough secret', () => {
  expect(() => readConfig({ ...env, JWT_SECRET: 'short' })).toThrow('32');
  expect(() => readConfig({ ...env, JWT_SECRET: undefined })).toThrow('JWT_SECRET');
});

it('reads a Redis URL, including TLS', () => {
  expect(redisOptions('rediss://user:p%40ss@host:6380/2')).toMatchObject({
    host: 'host', port: 6380, username: 'user', password: 'p@ss', db: 2, tls: {},
  });
});
