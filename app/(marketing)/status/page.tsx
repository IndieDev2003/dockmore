import { AlertTriangle, CheckCircle2 } from "lucide-react";
import mongoose from "mongoose";
import type { Metadata } from "next";
import { Suspense } from "react";
import { SeoBreadcrumbs } from "@/components/seo/breadcrumbs";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { connectDB } from "@/lib/db/mongoose";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Service Status",
  description:
    "Live operational status of DockMore web application, database, and background worker queues.",
  path: "/status",
});

async function LiveStatusContent() {
  let dbConnected = false;
  if (process.env.MONGODB_URI) {
    try {
      await connectDB();
      dbConnected = mongoose.connection.readyState === 1;
    } catch {
      dbConnected = false;
    }
  }
  const redisConfigured = Boolean(process.env.REDIS_URL);
  const checkedAt = new Date().toISOString();

  const components = [
    {
      name: "Web Application & API",
      status: "Operational",
      ok: true,
      detail: "Public marketing pages, authentication, and /api/v1 endpoints responding.",
    },
    {
      name: "Metadata Database (MongoDB)",
      status: dbConnected ? "Operational" : "Degraded / Unconfigured",
      ok: dbConnected,
      detail: dbConnected
        ? "Connected and accepting workspace metadata queries."
        : "Database connection unavailable or not configured in this environment.",
    },
    {
      name: "Background Transfer & Sync Queues (Redis/BullMQ)",
      status: redisConfigured ? "Configured" : "Not Configured",
      ok: redisConfigured,
      detail: redisConfigured
        ? "Redis queue URL configured for BullMQ transfer, indexing, and sync workers."
        : "REDIS_URL is not configured; transfers remain queued in MongoDB until Redis is active.",
    },
  ];

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">Last checked: {checkedAt}</p>
      <div className="grid gap-4">
        {components.map((comp) => (
          <Card key={comp.name}>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-base">{comp.name}</CardTitle>
                <Badge variant={comp.ok ? "secondary" : "outline"} className="gap-1.5">
                  {comp.ok ? (
                    <CheckCircle2 className="size-3.5 text-emerald-500" />
                  ) : (
                    <AlertTriangle className="size-3.5 text-amber-500" />
                  )}
                  {comp.status}
                </Badge>
              </div>
              <CardDescription>{comp.detail}</CardDescription>
            </CardHeader>
            <CardContent />
          </Card>
        ))}
      </div>
    </div>
  );
}

export default function StatusPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-14 sm:px-6">
      <SeoBreadcrumbs
        items={[
          { name: "Home", path: "/" },
          { name: "Service Status", path: "/status" },
        ]}
      />
      <header className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">Service Status</h1>
        <p className="text-muted-foreground">
          Current health of DockMore platform services. Third-party storage provider uptime depends
          on Cloudflare, AWS, Google, or your S3-compatible provider.
        </p>
      </header>

      <Suspense fallback={<Skeleton className="h-64 w-full rounded-xl" />}>
        <LiveStatusContent />
      </Suspense>
    </div>
  );
}
