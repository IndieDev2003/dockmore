import { type Job, Worker } from "bullmq";
import mongoose from "mongoose";
import { logger } from "@/lib/logger";
import { type IndexingQueuePayload, QUEUE_NAMES } from "@/lib/queue/queues";
import type { RedisConnectionConfig } from "@/lib/queue/redis";
import { runConnectionSync } from "@/modules/indexing/indexing.service";

export function startIndexingWorker(connection: RedisConnectionConfig) {
  const worker = new Worker<IndexingQueuePayload>(
    QUEUE_NAMES.INDEXING,
    async (job: Job<IndexingQueuePayload>) => {
      logger.info("Processing indexing job", {
        bullJobId: job.id,
        connectionId: job.data.connectionId,
        workspaceId: job.data.workspaceId,
      });
      await runConnectionSync({
        userId: job.data.ownerId,
        workspaceId: new mongoose.Types.ObjectId(job.data.workspaceId),
        connectionId: job.data.connectionId,
        mode: "scheduled",
        forceFull: job.data.forceFull ?? true,
      });
    },
    {
      connection,
      concurrency: 2,
    },
  );

  worker.on("failed", (job, error) => {
    logger.error("Indexing worker job failed", {
      bullJobId: job?.id,
      connectionId: job?.data?.connectionId,
      error,
    });
  });

  return worker;
}
