import { type Job, Worker } from "bullmq";
import { logger } from "@/lib/logger";
import { QUEUE_NAMES, type SyncQueuePayload } from "@/lib/queue/queues";
import type { RedisConnectionConfig } from "@/lib/queue/redis";
import { runConnectionSync } from "@/modules/indexing/indexing.service";

export function startSyncWorker(connection: RedisConnectionConfig) {
  const worker = new Worker<SyncQueuePayload>(
    QUEUE_NAMES.SYNC,
    async (job: Job<SyncQueuePayload>) => {
      logger.info("Processing sync job", {
        bullJobId: job.id,
        connectionId: job.data.connectionId,
        mode: job.data.mode,
      });
      await runConnectionSync({
        userId: job.data.userId,
        connectionId: job.data.connectionId,
        mode: job.data.mode,
      });
    },
    {
      connection,
      concurrency: 2,
    },
  );

  worker.on("failed", (job, error) => {
    logger.error("Sync worker job failed", {
      bullJobId: job?.id,
      connectionId: job?.data?.connectionId,
      error,
    });
  });

  return worker;
}
