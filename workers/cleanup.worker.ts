import { type Job, Worker } from "bullmq";
import { connectDB } from "@/lib/db/mongoose";
import { logger } from "@/lib/logger";
import { type CleanupQueuePayload, QUEUE_NAMES } from "@/lib/queue/queues";
import type { RedisConnectionConfig } from "@/lib/queue/redis";
import { UploadSessionModel } from "@/models/upload-session.model";
import { resolveOwnedConnectionAdapter } from "@/modules/connections/connection.service";

export async function cleanupExpiredUploads(): Promise<{
  expiredCount: number;
  abortedCount: number;
}> {
  await connectDB();

  const expiredSessions = await UploadSessionModel.find({
    status: { $in: ["initiated", "uploading"] },
    expiresAt: { $lt: new Date() },
  }).limit(100);

  let abortedCount = 0;
  for (const session of expiredSessions) {
    if (session.strategy === "multipart" && session.multipartUploadId) {
      try {
        const { adapter } = await resolveOwnedConnectionAdapter(
          session.workspaceId,
          session.connectionId.toString(),
        );
        await adapter.abortMultipartUpload?.(session.providerFileId, session.multipartUploadId);
        abortedCount += 1;
      } catch (error) {
        logger.warn("Failed to abort expired multipart upload on provider", {
          uploadSessionId: session._id.toString(),
          error,
        });
      }
    }

    session.status = "expired";
    await session.save();
  }

  return { expiredCount: expiredSessions.length, abortedCount };
}

export function startCleanupWorker(connection: RedisConnectionConfig) {
  const worker = new Worker<CleanupQueuePayload>(
    QUEUE_NAMES.CLEANUP,
    async (job: Job<CleanupQueuePayload>) => {
      logger.info("Running cleanup job", { bullJobId: job.id, reason: job.data.reason });
      const stats = await cleanupExpiredUploads();
      logger.info("Cleanup job finished", stats);
    },
    {
      connection,
      concurrency: 1,
    },
  );

  worker.on("failed", (job, error) => {
    logger.error("Cleanup worker job failed", { bullJobId: job?.id, error });
  });

  return worker;
}
