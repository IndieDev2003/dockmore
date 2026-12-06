import type IORedis from "ioredis";
import { RateLimitError } from "@/lib/errors";
import { createRedisClient } from "@/lib/queue/redis";

export interface RateLimitConfig {
  limit: number;
  windowSeconds: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  limit: number;
  resetAtSeconds: number;
}

interface MemoryBucket {
  count: number;
  expiresAtMs: number;
}

const MAX_MEMORY_ENTRIES = 10_000;
const memoryStore = new Map<string, MemoryBucket>();

let sharedRedisClient: IORedis | null | undefined;

function getSharedRedisClient(): IORedis | null {
  if (sharedRedisClient === undefined) {
    sharedRedisClient = createRedisClient();
  }
  return sharedRedisClient;
}

function checkMemoryRateLimit(key: string, config: RateLimitConfig): RateLimitResult {
  const now = Date.now();
  const windowMs = config.windowSeconds * 1000;

  if (memoryStore.size >= MAX_MEMORY_ENTRIES) {
    for (const [k, v] of memoryStore.entries()) {
      if (v.expiresAtMs <= now) {
        memoryStore.delete(k);
      }
    }
    if (memoryStore.size >= MAX_MEMORY_ENTRIES) {
      const oldestKey = memoryStore.keys().next().value;
      if (oldestKey) {
        memoryStore.delete(oldestKey);
      }
    }
  }

  const existing = memoryStore.get(key);
  if (!existing || existing.expiresAtMs <= now) {
    const expiresAtMs = now + windowMs;
    memoryStore.set(key, { count: 1, expiresAtMs });
    return {
      allowed: true,
      remaining: Math.max(0, config.limit - 1),
      limit: config.limit,
      resetAtSeconds: Math.ceil(expiresAtMs / 1000),
    };
  }

  existing.count += 1;
  const remaining = Math.max(0, config.limit - existing.count);
  return {
    allowed: existing.count <= config.limit,
    remaining,
    limit: config.limit,
    resetAtSeconds: Math.ceil(existing.expiresAtMs / 1000),
  };
}

export async function checkRateLimit(
  key: string,
  config: RateLimitConfig,
): Promise<RateLimitResult> {
  const redis = getSharedRedisClient();
  if (redis && redis.status === "ready") {
    try {
      const redisKey = `dockmore:rl:${key}`;
      const count = await redis.incr(redisKey);
      if (count === 1) {
        await redis.expire(redisKey, config.windowSeconds);
      }
      const ttl = await redis.ttl(redisKey);
      const resetAtSeconds =
        Math.floor(Date.now() / 1000) + (ttl > 0 ? ttl : config.windowSeconds);
      return {
        allowed: count <= config.limit,
        remaining: Math.max(0, config.limit - count),
        limit: config.limit,
        resetAtSeconds,
      };
    } catch {
      // Fallback cleanly to in-memory limiter if Redis temporarily drops
    }
  }

  return checkMemoryRateLimit(key, config);
}

export function resetMemoryRateLimits(): void {
  memoryStore.clear();
}

export async function enforceApiRateLimit(
  request: Request,
  scope: string,
  identity?: string,
  config: RateLimitConfig = { limit: 120, windowSeconds: 60 },
): Promise<void> {
  const forwardedFor = request.headers.get("x-forwarded-for");
  const clientIp = forwardedFor ? forwardedFor.split(",")[0]?.trim() : "unknown";
  const key = `${scope}:${identity ?? clientIp}`;
  const result = await checkRateLimit(key, config);

  if (!result.allowed) {
    const retryAfter = Math.max(1, result.resetAtSeconds - Math.floor(Date.now() / 1000));
    throw new RateLimitError("Too many requests. Please slow down and try again.", retryAfter);
  }
}
