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
  BILLING_RECONCILIATION: "dockmore-billing-reconciliation",
  NOTIFICATIONS: "dockmore-notifications",
  CONTENT: "dockmore-content",
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

export interface BaseJobPayload {
  ownerId: string;
  workspaceId: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface TransferQueuePayload extends BaseJobPayload {
  transferJobId: string;
  priorityQueue?: boolean;
}

export interface IndexingQueuePayload extends BaseJobPayload {
  connectionId: string;
  forceFull?: boolean;
}

export interface SyncQueuePayload extends BaseJobPayload {
  connectionId: string;
  mode: "manual" | "scheduled" | "event";
}

export interface CleanupQueuePayload {
  reason: "scheduled" | "manual";
  createdAt: string;
}

export interface BillingReconciliationPayload {
  reason: "scheduled" | "manual";
  createdAt: string;
}

export interface NotificationQueuePayload extends BaseJobPayload {
  type: string;
  title: string;
  message: string;
  severity: "info" | "success" | "warning" | "error";
  actionUrl?: string;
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
      priority: payload.priorityQueue ? 1 : 5,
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
      jobId: payload.idempotencyKey,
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
      jobId: payload.idempotencyKey,
    });
    return true;
  } catch (error) {
    logger.warn("Failed to enqueue sync job", { connectionId: payload.connectionId, error });
    return false;
  }
}

export async function enqueueNotificationJob(payload: NotificationQueuePayload): Promise<boolean> {
  const queue = getQueue(QUEUE_NAMES.NOTIFICATIONS);
  if (!queue) return false;
  try {
    await queue.add("deliver-notification", payload, {
      jobId: payload.idempotencyKey,
    });
    return true;
  } catch (error) {
    logger.warn("Failed to enqueue notification job", { error });
    return false;
  }
}

export async function closeAllQueues(): Promise<void> {
  await Promise.all(
    Array.from(queueCache.values()).map((queue) => queue.close().catch(() => undefined)),
  );
  queueCache.clear();
}
