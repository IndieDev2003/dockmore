import IORedis from "ioredis";
import { getQueue, QUEUE_NAMES } from "@/lib/queue/queues";
import { parseRedisConnectionConfig } from "@/lib/queue/redis";

export interface RedisPingResult {
  status: "ok" | "unconfigured" | "error";
  latencyMs: number | null;
}

export interface QueueMetricRow {
  name: string;
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
  paused: boolean;
}

export interface QueueHealthSnapshot {
  redis: RedisPingResult;
  queues: QueueMetricRow[];
  memory: {
    rssMb: number;
    heapUsedMb: number;
  };
  uptimeSeconds: number;
}

export async function pingRedis(timeoutMs = 2000): Promise<RedisPingResult> {
  const config = parseRedisConnectionConfig();
  if (!config) {
    return { status: "unconfigured", latencyMs: null };
  }

  const startedAt = Date.now();
  const client = new IORedis({
    ...config,
    lazyConnect: true,
    connectTimeout: timeoutMs,
    maxRetriesPerRequest: 1,
    retryStrategy: () => null,
  });

  // Prevent unhandled error event crashes during transient failures
  client.on("error", () => undefined);

  try {
    await Promise.race([
      (async () => {
        await client.connect();
        await client.ping();
      })(),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("Redis ping timeout")), timeoutMs),
      ),
    ]);

    return {
      status: "ok",
      latencyMs: Date.now() - startedAt,
    };
  } catch {
    return {
      status: "error",
      latencyMs: null,
    };
  } finally {
    client.disconnect();
  }
}

export async function getQueueHealthSnapshot(): Promise<QueueHealthSnapshot> {
  const mem = process.memoryUsage();
  const memory = {
    rssMb: Math.round(mem.rss / (1024 * 1024)),
    heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
  };
  const uptimeSeconds = Math.round(process.uptime());

  const redis = await pingRedis(1500);
  if (redis.status !== "ok") {
    return {
      redis,
      queues: [],
      memory,
      uptimeSeconds,
    };
  }

  const queueNames = Object.values(QUEUE_NAMES);
  const queues: QueueMetricRow[] = [];

  for (const name of queueNames) {
    const queue = getQueue(name);
    if (!queue) continue;

    try {
      const [counts, paused] = await Promise.all([
        queue.getJobCounts("waiting", "active", "completed", "failed", "delayed"),
        queue.isPaused(),
      ]);
      queues.push({
        name,
        waiting: counts.waiting ?? 0,
        active: counts.active ?? 0,
        completed: counts.completed ?? 0,
        failed: counts.failed ?? 0,
        delayed: counts.delayed ?? 0,
        paused,
      });
    } catch {
      queues.push({
        name,
        waiting: 0,
        active: 0,
        completed: 0,
        failed: 0,
        delayed: 0,
        paused: false,
      });
    }
  }

  return {
    redis,
    queues,
    memory,
    uptimeSeconds,
  };
}
