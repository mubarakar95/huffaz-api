/** Everything read from the environment, checked once at start-up. No default secrets. */
export type Config = {
  databaseUrl: string;
  mongoUrl: string;
  redisUrl: string;
  jwtSecret: string;
  port: number;
  authRateLimit: number;
  notifyWebhookUrl?: string;
};

export function readConfig(env: Record<string, string | undefined> = process.env): Config {
  const need = (name: string): string => {
    const value = env[name];
    if (!value) throw new Error(`Set ${name} (see .env.example)`);
    return value;
  };
  const jwtSecret = need('JWT_SECRET');
  if (jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
  return {
    databaseUrl: need('DATABASE_URL'),
    mongoUrl: need('MONGO_URL'),
    redisUrl: need('REDIS_URL'),
    jwtSecret,
    port: Number(env.PORT ?? 3000),
    authRateLimit: Number(env.AUTH_RATE_LIMIT ?? 10),
    notifyWebhookUrl: env.NOTIFY_WEBHOOK_URL || undefined,
  };
}

/** Connection options for ioredis and BullMQ from a redis:// or rediss:// URL. */
export function redisOptions(url: string) {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: Number(u.port || 6379),
    username: u.username || undefined,
    password: u.password ? decodeURIComponent(u.password) : undefined,
    db: Number(u.pathname.slice(1) || 0),
    tls: u.protocol === 'rediss:' ? {} : undefined,
  };
}
