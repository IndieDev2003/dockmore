import { connectDB } from "@/lib/db/mongoose";
import { logger } from "@/lib/logger";
import { captureException } from "@/lib/monitoring/error-tracker";
import { closeAllQueues, getQueue, QUEUE_NAMES } from "@/lib/queue/queues";
import { parseRedisConnectionConfig } from "@/lib/queue/redis";
import { startBillingReconciliationWorker } from "@/workers/billing-reconciliation.worker";
import { startCleanupWorker } from "@/workers/cleanup.worker";
import { startContentWorker } from "@/workers/content.worker";
import { startIndexingWorker } from "@/workers/indexing.worker";
import { startNotificationWorker } from "@/workers/notification.worker";
import { startSyncWorker } from "@/workers/sync.worker";
import { startTransferWorker } from "@/workers/transfer.worker";

async function main() {
  const redisConfig = parseRedisConnectionConfig();
  if (!redisConfig) {
    logger.error("REDIS_URL is required to run DockMore background workers");
    process.exit(1);
  }

  await connectDB();

  const workers = [
    startTransferWorker(redisConfig),
    startIndexingWorker(redisConfig),
    startSyncWorker(redisConfig),
    startCleanupWorker(redisConfig),
    startBillingReconciliationWorker(redisConfig),
    startNotificationWorker(redisConfig),
    startContentWorker(redisConfig),
  ];

  // Register recurring cleanup job every 30 minutes
  const cleanupQueue = getQueue(QUEUE_NAMES.CLEANUP);
  if (cleanupQueue) {
    await cleanupQueue.upsertJobScheduler(
      "expired-upload-cleanup",
      { every: 30 * 60 * 1000 },
      {
        name: "cleanup-expired-uploads",
        data: { reason: "scheduled", createdAt: new Date().toISOString() },
      },
    );
  }

  // Register recurring billing grace-period and cancellation reconciliation every hour
  const billingQueue = getQueue(QUEUE_NAMES.BILLING_RECONCILIATION);
  if (billingQueue) {
    await billingQueue.upsertJobScheduler(
      "billing-subscription-reconciliation",
      { every: 60 * 60 * 1000 },
      {
        name: "reconcile-subscriptions",
        data: { reason: "scheduled", createdAt: new Date().toISOString() },
      },
    );
  }

  // Register recurring scheduled blog publisher (human-approved posts only) every 5 minutes
  const contentQueue = getQueue(QUEUE_NAMES.CONTENT);
  if (contentQueue) {
    await contentQueue.upsertJobScheduler(
      "publish-scheduled-blogs",
      { every: 5 * 60 * 1000 },
      {
        name: "publish-scheduled-blogs",
        data: { reason: "scheduled", createdAt: new Date().toISOString() },
      },
    );
  }

  logger.info("DockMore background workers started", {
    queues: [
      QUEUE_NAMES.TRANSFERS,
      QUEUE_NAMES.INDEXING,
      QUEUE_NAMES.SYNC,
      QUEUE_NAMES.CLEANUP,
      QUEUE_NAMES.BILLING_RECONCILIATION,
      QUEUE_NAMES.NOTIFICATIONS,
      QUEUE_NAMES.CONTENT,
    ],
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info("Gracefully shutting down DockMore workers", { signal });
    await Promise.all(workers.map((w) => w.close().catch(() => undefined)));
    await closeAllQueues();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("unhandledRejection", (reason) => {
    captureException(reason, { source: "worker_unhandled_rejection" });
  });
  process.on("uncaughtException", (error) => {
    captureException(error, { source: "worker_uncaught_exception" });
    void shutdown("uncaughtException");
  });
}

main().catch((error) => {
  logger.error("Worker bootstrap failed", { error });
  captureException(error, { source: "worker_bootstrap" });
  process.exit(1);
});
