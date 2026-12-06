import { type Job, Worker } from "bullmq";
import { logger } from "@/lib/logger";
import {
  type BillingReconciliationPayload,
  QUEUE_NAMES,
} from "@/lib/queue/queues";
import type { RedisConnectionConfig } from "@/lib/queue/redis";
import { reconcileExpiredSubscriptions } from "@/modules/billing/billing.service";

export function startBillingReconciliationWorker(connection: RedisConnectionConfig) {
  const worker = new Worker<BillingReconciliationPayload>(
    QUEUE_NAMES.BILLING_RECONCILIATION,
    async (job: Job<BillingReconciliationPayload>) => {
      logger.info("Running billing reconciliation job", {
        bullJobId: job.id,
        reason: job.data.reason,
      });
      const result = await reconcileExpiredSubscriptions();
      logger.info("Billing reconciliation completed", result);
    },
    {
      connection,
      concurrency: 1,
    },
  );

  worker.on("failed", (job, error) => {
    logger.error("Billing reconciliation worker failed", { bullJobId: job?.id, error });
  });

  return worker;
}
