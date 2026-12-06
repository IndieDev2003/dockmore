import { connectDB } from "@/lib/db/mongoose";
import { logger } from "@/lib/logger";
import { closeAllQueues, getQueue, QUEUE_NAMES } from "@/lib/queue/queues";
import { parseRedisConnectionConfig } from "@/lib/queue/redis";
import { startBillingReconciliationWorker } from "@/workers/billing-reconciliation.worker";
import { startCleanupWorker } from "@/workers/cleanup.worker";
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

  logger.info("DockMore background workers started", {
    queues: [
      QUEUE_NAMES.TRANSFERS,
      QUEUE_NAMES.INDEXING,
      QUEUE_NAMES.SYNC,
      QUEUE_NAMES.CLEANUP,
      QUEUE_NAMES.BILLING_RECONCILIATION,
      QUEUE_NAMES.NOTIFICATIONS,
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
}

main().catch((error) => {
  logger.error("Worker bootstrap failed", { error });
  process.exit(1);
});
