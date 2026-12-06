import mongoose from "mongoose";
import { connectDB } from "@/lib/db/mongoose";
import { NotFoundError, TransferError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { enqueueTransferJob } from "@/lib/queue/queues";
import { FileCacheModel } from "@/models/file-cache.model";
import { StorageConnectionModel } from "@/models/storage-connection.model";
import {
  type TransferJobDocument,
  TransferJobModel,
  type TransferStatus,
} from "@/models/transfer-job.model";
import { recordActivity } from "@/modules/activity/activity.service";
import { resolveOwnedConnectionAdapter } from "@/modules/connections/connection.service";
import { upsertFilesIntoCache } from "@/modules/files/file.service";
import type { ProviderFile, StorageProviderAdapter } from "@/providers/contracts/storage-provider";

export interface PublicTransferJob {
  id: string;
  sourceConnectionId: string;
  sourceConnectionName?: string;
  destinationConnectionId: string;
  destinationConnectionName?: string;
  sourceFileId: string;
  sourceFileName: string;
  destinationParentId?: string;
  destinationFileId?: string;
  destinationName?: string;
  operation: "copy" | "move";
  status: TransferStatus;
  totalBytes?: number;
  transferredBytes: number;
  progress: number;
  attempts: number;
  partialCompletion: boolean;
  error?: string;
  idempotencyKey?: string;
  startedAt?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export function calculateTransferProgress(transferredBytes: number, totalBytes?: number): number {
  if (!totalBytes || totalBytes <= 0) {
    return transferredBytes > 0 ? 50 : 0;
  }
  return Math.min(100, Math.max(0, Math.round((transferredBytes / totalBytes) * 100)));
}

export function verifyTransferIntegrity(
  source: Pick<ProviderFile, "size" | "checksum">,
  destination: Pick<ProviderFile, "size" | "checksum">,
): { ok: boolean; reason?: string } {
  if (
    source.size !== undefined &&
    destination.size !== undefined &&
    source.size !== destination.size
  ) {
    return {
      ok: false,
      reason: `Destination size mismatch (expected ${source.size} bytes, got ${destination.size} bytes)`,
    };
  }

  // Only compare checksums when both providers expose an equivalent non-multipart hex MD5/SHA256
  if (
    source.checksum &&
    destination.checksum &&
    !source.checksum.includes("-") &&
    !destination.checksum.includes("-") &&
    source.checksum.length === destination.checksum.length &&
    source.checksum.toLowerCase() !== destination.checksum.toLowerCase()
  ) {
    return {
      ok: false,
      reason: "Destination checksum mismatch",
    };
  }

  return { ok: true };
}

export interface ExecuteTransferContext {
  operation: "copy" | "move";
  sameConnection: boolean;
  sourceAdapter: StorageProviderAdapter;
  destinationAdapter: StorageProviderAdapter;
  sourceFileId: string;
  destinationParentId?: string;
  destinationName?: string;
  existingDestinationFileId?: string;
  isCancelled: () => Promise<boolean>;
  onStageChange: (update: {
    status: TransferStatus;
    totalBytes?: number;
    transferredBytes?: number;
    progress?: number;
    destinationFileId?: string;
    partialCompletion?: boolean;
    error?: string;
  }) => Promise<void>;
}

/**
 * Pure, testable cross-cloud transfer executor enforcing copy/move verification rules:
 * - Never deletes source before destination verification succeeds.
 * - Reports partial completion if source deletion fails after verified copy.
 * - Skips re-copying if a previous attempt already verified destinationFileId on a move.
 */
export async function executeTransferWithAdapters(ctx: ExecuteTransferContext): Promise<{
  destinationFile: ProviderFile;
  partialCompletion: boolean;
  warning?: string;
}> {
  await ctx.onStageChange({ status: "preparing", progress: 0 });
  if (await ctx.isCancelled()) {
    throw new TransferError("Transfer cancelled before preparation");
  }

  const sourceMeta = await ctx.sourceAdapter.getMetadata(ctx.sourceFileId);
  if (sourceMeta.isFolder) {
    throw new ValidationError(
      "Direct transfer of folders is not supported; transfer individual files.",
    );
  }

  const targetName = ctx.destinationName?.trim() || sourceMeta.name;
  const totalBytes = sourceMeta.size;
  let destinationFile: ProviderFile;

  // Guard against re-copying if a prior move already copied & verified destination before failing source delete
  if (ctx.operation === "move" && ctx.existingDestinationFileId) {
    destinationFile = await ctx.destinationAdapter.getMetadata(ctx.existingDestinationFileId);
  } else {
    await ctx.onStageChange({
      status: "transferring",
      totalBytes,
      transferredBytes: 0,
      progress: 0,
    });

    if (await ctx.isCancelled()) {
      throw new TransferError("Transfer cancelled before data stream started");
    }

    if (
      ctx.sameConnection &&
      ctx.sourceAdapter.capabilities.supportsNativeCopy &&
      typeof ctx.sourceAdapter.nativeCopy === "function"
    ) {
      destinationFile = await ctx.sourceAdapter.nativeCopy(
        ctx.sourceFileId,
        ctx.destinationParentId,
        targetName,
      );
      await ctx.onStageChange({
        status: "verifying",
        totalBytes,
        transferredBytes: totalBytes ?? destinationFile.size ?? 0,
        progress: 95,
        destinationFileId: destinationFile.providerFileId,
      });
    } else {
      const download = await ctx.sourceAdapter.downloadStream(ctx.sourceFileId);
      let lastReportedProgress = 0;

      destinationFile = await ctx.destinationAdapter.uploadStream({
        parentId: ctx.destinationParentId,
        fileName: targetName,
        mimeType: download.mimeType || sourceMeta.mimeType || "application/octet-stream",
        size: download.size ?? totalBytes,
        stream: download.stream,
        onProgress: (transferredBytes) => {
          const pct = Math.min(94, calculateTransferProgress(transferredBytes, totalBytes));
          if (pct >= lastReportedProgress + 5) {
            lastReportedProgress = pct;
            void ctx.onStageChange({
              status: "transferring",
              totalBytes,
              transferredBytes,
              progress: pct,
            });
          }
        },
      });

      await ctx.onStageChange({
        status: "verifying",
        totalBytes,
        transferredBytes: destinationFile.size ?? totalBytes ?? 0,
        progress: 95,
        destinationFileId: destinationFile.providerFileId,
      });
    }

    // Verify destination metadata independently before marking complete or deleting source
    const verifiedDest = await ctx.destinationAdapter.getMetadata(destinationFile.providerFileId);
    const integrity = verifyTransferIntegrity(sourceMeta, verifiedDest);
    if (!integrity.ok) {
      throw new TransferError(integrity.reason ?? "Destination verification failed");
    }
    destinationFile = verifiedDest;
  }

  if (ctx.operation === "move") {
    try {
      await ctx.sourceAdapter.deleteItem(ctx.sourceFileId);
    } catch (deleteError) {
      const warning =
        "File was copied and verified at destination, but deleting the source file failed (partially completed move).";
      await ctx.onStageChange({
        status: "failed",
        destinationFileId: destinationFile.providerFileId,
        partialCompletion: true,
        progress: 98,
        error: warning,
      });
      return { destinationFile, partialCompletion: true, warning };
    }
  }

  await ctx.onStageChange({
    status: "completed",
    totalBytes,
    transferredBytes: destinationFile.size ?? totalBytes ?? 0,
    progress: 100,
    destinationFileId: destinationFile.providerFileId,
    partialCompletion: false,
  });

  return { destinationFile, partialCompletion: false };
}

function serializeTransfer(
  doc: TransferJobDocument | (Record<string, unknown> & { _id: mongoose.Types.ObjectId }),
  connNames: Map<string, string>,
): PublicTransferJob {
  const d = doc as unknown as TransferJobDocument;
  const srcId = d.sourceConnectionId.toString();
  const dstId = d.destinationConnectionId.toString();

  return {
    id: d._id.toString(),
    sourceConnectionId: srcId,
    sourceConnectionName: connNames.get(srcId),
    destinationConnectionId: dstId,
    destinationConnectionName: connNames.get(dstId),
    sourceFileId: d.sourceFileId,
    sourceFileName: d.sourceFileName,
    destinationParentId: d.destinationParentId,
    destinationFileId: d.destinationFileId,
    destinationName: d.destinationName,
    operation: d.operation,
    status: d.status,
    totalBytes: d.totalBytes,
    transferredBytes: d.transferredBytes,
    progress: d.progress,
    attempts: d.attempts,
    partialCompletion: Boolean(d.partialCompletion),
    error: d.error,
    idempotencyKey: d.idempotencyKey,
    startedAt: d.startedAt?.toISOString(),
    completedAt: d.completedAt?.toISOString(),
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
  };
}

export async function createTransferJob(params: {
  userId: string;
  sourceConnectionId: string;
  destinationConnectionId: string;
  sourceFileId: string;
  destinationParentId?: string;
  destinationName?: string;
  operation: "copy" | "move";
  idempotencyKey?: string;
}): Promise<{ transfer: PublicTransferJob; enqueued: boolean; deduplicated: boolean }> {
  await connectDB();

  if (params.idempotencyKey) {
    const existing = await TransferJobModel.findOne({
      userId: params.userId,
      idempotencyKey: params.idempotencyKey,
    }).lean();
    if (existing) {
      const conns = await StorageConnectionModel.find({ userId: params.userId })
        .select("name")
        .lean();
      const nameMap = new Map(conns.map((c) => [c._id.toString(), c.name]));
      return {
        transfer: serializeTransfer(existing, nameMap),
        enqueued: true,
        deduplicated: true,
      };
    }
  }

  // Verify user owns BOTH source and destination connections
  const [{ connection: srcConn, adapter: srcAdapter }, { connection: dstConn }] = await Promise.all(
    [
      resolveOwnedConnectionAdapter(params.userId, params.sourceConnectionId),
      resolveOwnedConnectionAdapter(params.userId, params.destinationConnectionId),
    ],
  );

  const sourceMeta = await srcAdapter.getMetadata(params.sourceFileId);
  if (sourceMeta.isFolder) {
    throw new ValidationError("Folder transfers are not supported yet; select individual files.");
  }

  const job = await TransferJobModel.create({
    userId: params.userId,
    sourceConnectionId: srcConn._id,
    destinationConnectionId: dstConn._id,
    sourceFileId: sourceMeta.providerFileId,
    sourceFileName: sourceMeta.name,
    destinationParentId: params.destinationParentId,
    destinationName: params.destinationName ?? sourceMeta.name,
    operation: params.operation,
    status: "queued",
    totalBytes: sourceMeta.size,
    transferredBytes: 0,
    progress: 0,
    attempts: 0,
    idempotencyKey: params.idempotencyKey,
  });

  const enqueued = await enqueueTransferJob({
    transferJobId: job._id.toString(),
    userId: params.userId,
  });

  await recordActivity({
    userId: params.userId,
    connectionId: srcConn._id,
    action: `transfer.${params.operation}.queued`,
    resourceType: "transfer",
    resourceId: job._id.toString(),
    resourceName: sourceMeta.name,
    status: "success",
    details: {
      sourceConnectionId: srcConn._id.toString(),
      destinationConnectionId: dstConn._id.toString(),
      enqueued,
    },
  });

  const nameMap = new Map<string, string>([
    [srcConn._id.toString(), srcConn.name],
    [dstConn._id.toString(), dstConn.name],
  ]);

  return {
    transfer: serializeTransfer(job, nameMap),
    enqueued,
    deduplicated: false,
  };
}

export async function processTransferJobById(
  transferJobId: string,
  expectedUserId?: string,
): Promise<void> {
  await connectDB();
  if (!mongoose.isValidObjectId(transferJobId)) {
    throw new ValidationError("Invalid transfer job ID");
  }

  const filter: Record<string, unknown> = { _id: new mongoose.Types.ObjectId(transferJobId) };
  if (expectedUserId) {
    filter.userId = expectedUserId;
  }

  const job = await TransferJobModel.findOne(filter);
  if (!job) {
    throw new NotFoundError("Transfer job not found");
  }

  if (job.status === "completed" || job.status === "cancelled") {
    return;
  }

  job.attempts += 1;
  job.startedAt = job.startedAt ?? new Date();
  job.error = undefined;
  await job.save();

  const srcConnId = job.sourceConnectionId.toString();
  const dstConnId = job.destinationConnectionId.toString();

  try {
    const { adapter: sourceAdapter } = await resolveOwnedConnectionAdapter(job.userId, srcConnId);
    const { adapter: destinationAdapter } =
      srcConnId === dstConnId
        ? { adapter: sourceAdapter }
        : await resolveOwnedConnectionAdapter(job.userId, dstConnId);

    const outcome = await executeTransferWithAdapters({
      operation: job.operation,
      sameConnection: srcConnId === dstConnId,
      sourceAdapter,
      destinationAdapter,
      sourceFileId: job.sourceFileId,
      destinationParentId: job.destinationParentId,
      destinationName: job.destinationName,
      existingDestinationFileId: job.partialCompletion ? job.destinationFileId : undefined,
      isCancelled: async () => {
        const latest = await TransferJobModel.findById(job._id).select("status").lean();
        return latest?.status === "cancelled";
      },
      onStageChange: async (update) => {
        const $set: Record<string, unknown> = { status: update.status };
        if (update.totalBytes !== undefined) $set.totalBytes = update.totalBytes;
        if (update.transferredBytes !== undefined) $set.transferredBytes = update.transferredBytes;
        if (update.progress !== undefined) $set.progress = update.progress;
        if (update.destinationFileId !== undefined)
          $set.destinationFileId = update.destinationFileId;
        if (update.partialCompletion !== undefined)
          $set.partialCompletion = update.partialCompletion;
        if (update.error !== undefined) $set.error = update.error;
        if (update.status === "completed" || update.status === "failed") {
          $set.completedAt = new Date();
        }
        await TransferJobModel.updateOne({ _id: job._id }, { $set });
      },
    });

    // Update metadata cache for destination (and remove source cache on completed move)
    await upsertFilesIntoCache(job.userId, job.destinationConnectionId, [outcome.destinationFile]);
    if (job.operation === "move" && !outcome.partialCompletion) {
      await FileCacheModel.deleteOne({
        userId: job.userId,
        connectionId: job.sourceConnectionId,
        providerFileId: job.sourceFileId,
      });
    }

    await recordActivity({
      userId: job.userId,
      connectionId: job.destinationConnectionId,
      action: outcome.partialCompletion
        ? `transfer.${job.operation}.partial`
        : `transfer.${job.operation}.completed`,
      resourceType: "transfer",
      resourceId: job._id.toString(),
      resourceName: job.destinationName ?? job.sourceFileName,
      status: outcome.partialCompletion ? "failure" : "success",
      details: outcome.warning ? { warning: outcome.warning } : undefined,
    });
  } catch (error) {
    const latest = await TransferJobModel.findById(job._id).select("status").lean();
    if (latest?.status === "cancelled") {
      return;
    }

    const message = error instanceof Error ? error.message : "Transfer failed";
    await TransferJobModel.updateOne(
      { _id: job._id },
      {
        $set: {
          status: "failed",
          error: message,
          completedAt: new Date(),
        },
      },
    );

    logger.error("Transfer job execution failed", {
      transferJobId: job._id.toString(),
      error,
    });

    await recordActivity({
      userId: job.userId,
      connectionId: job.sourceConnectionId,
      action: `transfer.${job.operation}.failed`,
      resourceType: "transfer",
      resourceId: job._id.toString(),
      resourceName: job.sourceFileName,
      status: "failure",
      details: { message },
    });

    throw error;
  }
}

export async function listUserTransfers(params: {
  userId: string;
  status?: TransferStatus;
  page?: number;
  pageSize?: number;
}) {
  await connectDB();
  const page = Math.max(params.page ?? 1, 1);
  const pageSize = Math.min(Math.max(params.pageSize ?? 50, 1), 100);

  const filter: Record<string, unknown> = { userId: params.userId };
  if (params.status) {
    filter.status = params.status;
  }

  const [docs, total, connections] = await Promise.all([
    TransferJobModel.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .lean(),
    TransferJobModel.countDocuments(filter),
    StorageConnectionModel.find({ userId: params.userId }).select("name").lean(),
  ]);

  const nameMap = new Map(connections.map((c) => [c._id.toString(), c.name]));

  return {
    transfers: docs.map((d) => serializeTransfer(d, nameMap)),
    total,
    page,
    pageSize,
  };
}

export async function getUserTransfer(userId: string, transferId: string) {
  await connectDB();
  if (!mongoose.isValidObjectId(transferId)) {
    throw new ValidationError("Invalid transfer ID");
  }
  const doc = await TransferJobModel.findOne({ _id: transferId, userId }).lean();
  if (!doc) {
    throw new NotFoundError("Transfer job not found");
  }
  const connections = await StorageConnectionModel.find({ userId }).select("name").lean();
  const nameMap = new Map(connections.map((c) => [c._id.toString(), c.name]));
  return serializeTransfer(doc, nameMap);
}

export async function cancelUserTransfer(userId: string, transferId: string) {
  await connectDB();
  if (!mongoose.isValidObjectId(transferId)) {
    throw new ValidationError("Invalid transfer ID");
  }
  const doc = await TransferJobModel.findOne({ _id: transferId, userId });
  if (!doc) {
    throw new NotFoundError("Transfer job not found");
  }
  if (doc.status === "completed" || doc.status === "cancelled") {
    throw new ValidationError(`Cannot cancel transfer in "${doc.status}" state`);
  }

  doc.status = "cancelled";
  doc.completedAt = new Date();
  await doc.save();

  const connections = await StorageConnectionModel.find({ userId }).select("name").lean();
  const nameMap = new Map(connections.map((c) => [c._id.toString(), c.name]));
  return serializeTransfer(doc, nameMap);
}

export async function retryUserTransfer(userId: string, transferId: string) {
  await connectDB();
  if (!mongoose.isValidObjectId(transferId)) {
    throw new ValidationError("Invalid transfer ID");
  }
  const doc = await TransferJobModel.findOne({ _id: transferId, userId });
  if (!doc) {
    throw new NotFoundError("Transfer job not found");
  }
  if (doc.status !== "failed" && doc.status !== "cancelled") {
    throw new ValidationError("Only failed or cancelled transfers can be retried");
  }

  doc.status = "queued";
  doc.error = undefined;
  doc.progress = doc.partialCompletion ? 95 : 0;
  doc.completedAt = undefined;
  await doc.save();

  const enqueued = await enqueueTransferJob({
    transferJobId: doc._id.toString(),
    userId,
  });

  const connections = await StorageConnectionModel.find({ userId }).select("name").lean();
  const nameMap = new Map(connections.map((c) => [c._id.toString(), c.name]));
  return { transfer: serializeTransfer(doc, nameMap), enqueued };
}

export async function deleteUserTransferRecord(userId: string, transferId: string) {
  await connectDB();
  if (!mongoose.isValidObjectId(transferId)) {
    throw new ValidationError("Invalid transfer ID");
  }
  const doc = await TransferJobModel.findOne({ _id: transferId, userId });
  if (!doc) {
    throw new NotFoundError("Transfer job not found");
  }
  if (["preparing", "transferring", "verifying"].includes(doc.status)) {
    throw new ValidationError("Cancel an active transfer before removing its record");
  }

  await TransferJobModel.deleteOne({ _id: doc._id, userId });
  return { deleted: true, id: doc._id.toString() };
}
