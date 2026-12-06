import { type Job, Worker } from "bullmq";
import mongoose from "mongoose";
import { logger } from "@/lib/logger";
import {
  type NotificationQueuePayload,
  QUEUE_NAMES,
} from "@/lib/queue/queues";
import type { RedisConnectionConfig } from "@/lib/queue/redis";
import { createNotification } from "@/modules/notifications/notification.service";

export function startNotificationWorker(connection: RedisConnectionConfig) {
  const worker = new Worker<NotificationQueuePayload>(
    QUEUE_NAMES.NOTIFICATIONS,
    async (job: Job<NotificationQueuePayload>) => {
      await createNotification({
        ownerId: job.data.ownerId,
        workspaceId: new mongoose.Types.ObjectId(job.data.workspaceId),
        type: job.data.type,
        title: job.data.title,
        message: job.data.message,
        severity: job.data.severity,
        actionUrl: job.data.actionUrl,
      });
    },
    {
      connection,
      concurrency: 4,
    },
  );

  worker.on("failed", (job, error) => {
    logger.error("Notification worker failed", { bullJobId: job?.id, error });
  });

  return worker;
}
