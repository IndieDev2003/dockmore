import { type Job, Worker } from "bullmq";
import { logger } from "@/lib/logger";
import { QUEUE_NAMES, type TransferQueuePayload } from "@/lib/queue/queues";
import type { RedisConnectionConfig } from "@/lib/queue/redis";
import { processTransferJobById } from "@/modules/transfers/transfer.service";

export function startTransferWorker(connection: RedisConnectionConfig) {
  const concurrency = Math.max(
    1,
    Number.parseInt(process.env.TRANSFER_WORKER_CONCURRENCY ?? "3", 10) || 3,
  );

  const worker = new Worker<TransferQueuePayload>(
    QUEUE_NAMES.TRANSFERS,
    async (job: Job<TransferQueuePayload>) => {
      logger.info("Processing transfer job", {
        bullJobId: job.id,
        transferJobId: job.data.transferJobId,
        workspaceId: job.data.workspaceId,
        attempt: job.attemptsMade + 1,
      });

      await processTransferJobById(
        job.data.transferJobId,
        job.data.workspaceId,
        job.data.ownerId,
      );
    },
    {
      connection,
      concurrency,
      limiter: {
        max: 10,
        duration: 1000,
      },
    },
  );

  worker.on("completed", (job) => {
    logger.info("Transfer worker completed job", {
      bullJobId: job.id,
      transferJobId: job.data.transferJobId,
    });
  });

  worker.on("failed", (job, error) => {
    logger.error("Transfer worker job failed", {
      bullJobId: job?.id,
      transferJobId: job?.data?.transferJobId,
      error,
    });
  });

  return worker;
}
