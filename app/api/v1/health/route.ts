import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongoose";
import { pingRedis } from "@/lib/queue/monitoring";

export async function GET() {
  const startedAt = Date.now();
  let dbStatus: "ok" | "unconfigured" | "error" = "unconfigured";

  if (process.env.MONGODB_URI) {
    try {
      const conn = await connectDB();
      dbStatus = conn.connection.readyState === 1 ? "ok" : "error";
    } catch {
      dbStatus = "error";
    }
  }

  const redis = await pingRedis(1500);
  const healthy = dbStatus !== "error" && redis.status !== "error";
  const mem = process.memoryUsage();

  return NextResponse.json(
    {
      ok: healthy,
      service: "dockmore",
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      latencyMs: Date.now() - startedAt,
      memory: {
        rssMb: Math.round(mem.rss / (1024 * 1024)),
        heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
      },
      checks: {
        database: dbStatus,
        redis: redis.status,
        redisLatencyMs: redis.latencyMs,
        redisConfigured: Boolean(process.env.REDIS_URL),
      },
    },
    { status: healthy ? 200 : 503 },
  );
}
