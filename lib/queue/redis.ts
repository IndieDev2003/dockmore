import IORedis from "ioredis";
import { logger } from "@/lib/logger";

export interface RedisConnectionConfig {
  host: string;
  port: number;
  username?: string;
  password?: string;
  db?: number;
  tls?: Record<string, unknown>;
  maxRetriesPerRequest: null;
}

export function parseRedisConnectionConfig(redisUrl?: string): RedisConnectionConfig | null {
  const urlStr = (redisUrl ?? process.env.REDIS_URL)?.trim();
  if (!urlStr) {
    return null;
  }

  const parsed = new URL(urlStr);
  const dbPath = parsed.pathname.replace(/^\//, "");
  const db = dbPath ? Number.parseInt(dbPath, 10) : undefined;

  return {
    host: parsed.hostname || "127.0.0.1",
    port: parsed.port ? Number.parseInt(parsed.port, 10) : 6379,
    ...(parsed.username ? { username: decodeURIComponent(parsed.username) } : {}),
    ...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
    ...(db !== undefined && !Number.isNaN(db) ? { db } : {}),
    ...(parsed.protocol === "rediss:" ? { tls: {} } : {}),
    maxRetriesPerRequest: null,
  };
}

export function createRedisClient(): IORedis | null {
  const config = parseRedisConnectionConfig();
  if (!config) {
    return null;
  }
  const client = new IORedis(config);
  client.on("error", (error) => {
    logger.warn("Redis connection error", { error });
  });
  return client;
}
