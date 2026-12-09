import type { ConnectionOptions } from "bullmq";
import { Worker } from "bullmq";
import { logger } from "@/lib/logger";
import { QUEUE_NAMES } from "@/lib/queue/queues";
import { publishDueScheduledPosts } from "@/modules/blogs/blog.service";

export function startContentWorker(connection: ConnectionOptions): Worker {
  const worker = new Worker(
    QUEUE_NAMES.CONTENT,
    async () => {
      const publishedCount = await publishDueScheduledPosts();
      if (publishedCount > 0) {
        logger.info("Published human-approved scheduled blog posts", { count: publishedCount });
      }
    },
    {
      connection,
      concurrency: 1,
    },
  );

  worker.on("failed", (job, err) => {
    logger.error("Content scheduler worker job failed", {
      jobId: job?.id,
      error: err.message,
    });
  });

  return worker;
}
