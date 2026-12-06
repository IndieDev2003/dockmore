import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongoose";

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

  const healthy = dbStatus !== "error";

  return NextResponse.json(
    {
      ok: healthy,
      service: "dockmore",
      timestamp: new Date().toISOString(),
      latencyMs: Date.now() - startedAt,
      checks: {
        database: dbStatus,
        redisConfigured: Boolean(process.env.REDIS_URL),
      },
    },
    { status: healthy ? 200 : 503 },
  );
}
