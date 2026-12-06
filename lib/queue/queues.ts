import { Queue } from "bullmq";
import { logger } from "@/lib/logger";
import { parseRedisConnectionConfig } from "@/lib/queue/redis";

export const QUEUE_NAMES = {
  TRANSFERS: "dockmore-transfers",
  UPLOADS: "dockmore-uploads",
  DOWNLOADS: "dockmore-downloads",
  INDEXING: "dockmore-indexing",
  SYNC: "dockmore-sync",
  CLEANUP: "dockmore-cleanup",
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

export interface TransferQueuePayload {
  transferJobId: string;
  userId: string;
}

export interface IndexingQueuePayload {
  userId: string;
  connectionId: string;
  forceFull?: boolean;
}

export interface SyncQueuePayload {
  userId: string;
  connectionId: string;
  mode: "manual" | "scheduled" | "event";
}

export interface CleanupQueuePayload {
  reason: "scheduled" | "manual";
}

const queueCache = new Map<QueueName, Queue>();

export function getQueue(name: QueueName): Queue | null {
  const existing = queueCache.get(name);
  if (existing) {
    return existing;
  }

  const connection = parseRedisConnectionConfig();
  if (!connection) {
    return null;
  }

  const queue = new Queue(name, {
    connection,
    defaultJobOptions: {
      attempts: 4,
      backoff: {
        type: "exponential",
        delay: 2000,
      },
      removeOnComplete: { count: 500 },
      removeOnFail: { count: 1000 },
    },
  });

  queueCache.set(name, queue);
  return queue;
}

export async function enqueueTransferJob(payload: TransferQueuePayload): Promise<boolean> {
  const queue = getQueue(QUEUE_NAMES.TRANSFERS);
  if (!queue) {
    logger.warn("REDIS_URL not configured; transfer job remains queued in MongoDB", {
      transferJobId: payload.transferJobId,
    });
    return false;
  }

  try {
    await queue.add("transfer", payload, {
      jobId: payload.transferJobId,
      attempts: 3,
      backoff: {
        type: "exponential",
        delay: 3000,
      },
    });
    return true;
  } catch (error) {
    logger.error("Failed to enqueue transfer job in BullMQ", {
      transferJobId: payload.transferJobId,
      error,
    });
    return false;
  }
}

export async function enqueueIndexingJob(payload: IndexingQueuePayload): Promise<boolean> {
  const queue = getQueue(QUEUE_NAMES.INDEXING);
  if (!queue) return false;
  try {
    await queue.add("index-connection", payload, {
      jobId: `index:${payload.connectionId}:${Date.now()}`,
    });
    return true;
  } catch (error) {
    logger.warn("Failed to enqueue indexing job", { connectionId: payload.connectionId, error });
    return false;
  }
}

export async function enqueueSyncJob(payload: SyncQueuePayload): Promise<boolean> {
  const queue = getQueue(QUEUE_NAMES.SYNC);
  if (!queue) return false;
  try {
    await queue.add("sync-connection", payload, {
      jobId: `sync:${payload.connectionId}:${Date.now()}`,
    });
    return true;
  } catch (error) {
    logger.warn("Failed to enqueue sync job", { connectionId: payload.connectionId, error });
    return false;
  }
}

export async function closeAllQueues(): Promise<void> {
  await Promise.all(
    Array.from(queueCache.values()).map((queue) => queue.close().catch(() => undefined)),
  );
  queueCache.clear();
}
