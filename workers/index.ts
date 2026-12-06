import { connectDB } from "@/lib/db/mongoose";
import { logger } from "@/lib/logger";
import { closeAllQueues, getQueue, QUEUE_NAMES } from "@/lib/queue/queues";
import { parseRedisConnectionConfig } from "@/lib/queue/redis";
import { startCleanupWorker } from "@/workers/cleanup.worker";
import { startIndexingWorker } from "@/workers/indexing.worker";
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
  ];

  // Register recurring cleanup job every 30 minutes for expired incomplete multipart uploads
  const cleanupQueue = getQueue(QUEUE_NAMES.CLEANUP);
  if (cleanupQueue) {
    await cleanupQueue.upsertJobScheduler(
      "expired-upload-cleanup",
      { every: 30 * 60 * 1000 },
      {
        name: "cleanup-expired-uploads",
        data: { reason: "scheduled" },
      },
    );
  }

  logger.info("DockMore background workers started", {
    queues: [QUEUE_NAMES.TRANSFERS, QUEUE_NAMES.INDEXING, QUEUE_NAMES.SYNC, QUEUE_NAMES.CLEANUP],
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
