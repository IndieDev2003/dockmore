import mongoose from "mongoose";
import { assertActiveAccountAndWorkspace } from "@/lib/authorization/tenant";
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
  type TransferVerificationStatus,
} from "@/models/transfer-job.model";
import { UserProfileModel } from "@/models/user-profile.model";
import { WorkspaceModel } from "@/models/workspace.model";
import { recordActivity } from "@/modules/activity/activity.service";
import { resolveOwnedConnectionAdapter } from "@/modules/connections/connection.service";
import {
  checkEntitlement,
  checkUsageLimit,
} from "@/modules/entitlements/entitlement.service";
import { upsertFilesIntoCache } from "@/modules/files/file.service";
import { createNotification } from "@/modules/notifications/notification.service";
import { recordUsage } from "@/modules/usage/usage.service";
import type {
  ProviderFile,
  StorageProviderAdapter,
} from "@/providers/contracts/storage-provider";

export interface PublicTransferJob {
  id: string;
  workspaceId: string;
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
  verificationStatus: TransferVerificationStatus;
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

export function calculateTransferProgress(
  transferredBytes: number,
  totalBytes?: number,
): number {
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
    verificationStatus?: TransferVerificationStatus;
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
export async function executeTransferWithAdapters(
  ctx: ExecuteTransferContext,
): Promise<{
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

    const verifiedDest = await ctx.destinationAdapter.getMetadata(destinationFile.providerFileId);
    const integrity = verifyTransferIntegrity(sourceMeta, verifiedDest);
    if (!integrity.ok) {
      await ctx.onStageChange({
        status: "failed",
        verificationStatus: "failed",
        error: integrity.reason ?? "Destination verification failed",
      });
      throw new TransferError(integrity.reason ?? "Destination verification failed");
    }
    destinationFile = verifiedDest;
  }

  if (ctx.operation === "move") {
    try {
      await ctx.sourceAdapter.deleteItem(ctx.sourceFileId);
    } catch {
      const warning =
        "File was copied and verified at destination, but deleting the source file failed (partially completed move).";
      await ctx.onStageChange({
        status: "failed",
        verificationStatus: "verified",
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
    verificationStatus: "verified",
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
    workspaceId: d.workspaceId.toString(),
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
    verificationStatus: d.verificationStatus ?? "pending",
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
  workspaceId: mongoose.Types.ObjectId;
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
      workspaceId: params.workspaceId,
      idempotencyKey: params.idempotencyKey,
    }).lean();
    if (existing) {
      const conns = await StorageConnectionModel.find({ workspaceId: params.workspaceId })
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

  // Enforce plan entitlements and usage limits before creating job
  const entitlements = await checkEntitlement(
    params.workspaceId,
    "crossProviderTransfer",
    "cross-provider transfers",
  );
  await checkUsageLimit(params.workspaceId, "active_transfers", 1, params.userId);
  await checkUsageLimit(params.workspaceId, "transfer_jobs", 1, params.userId);

  const [{ connection: srcConn, adapter: srcAdapter }, { connection: dstConn }] =
    await Promise.all([
      resolveOwnedConnectionAdapter(params.workspaceId, params.sourceConnectionId),
      resolveOwnedConnectionAdapter(params.workspaceId, params.destinationConnectionId),
    ]);

  const sourceMeta = await srcAdapter.getMetadata(params.sourceFileId);
  if (sourceMeta.isFolder) {
    throw new ValidationError("Folder transfers are not supported yet; select individual files.");
  }

  if (sourceMeta.size && sourceMeta.size > 0) {
    await checkUsageLimit(
      params.workspaceId,
      "transfer_bytes_processed",
      sourceMeta.size,
      params.userId,
    );
  }

  const job = await TransferJobModel.create({
    userId: params.userId,
    workspaceId: params.workspaceId,
    sourceConnectionId: srcConn._id,
    destinationConnectionId: dstConn._id,
    sourceFileId: sourceMeta.providerFileId,
    sourceFileName: sourceMeta.name,
    destinationParentId: params.destinationParentId,
    destinationName: params.destinationName ?? sourceMeta.name,
    operation: params.operation,
    status: "queued",
    verificationStatus: "pending",
    totalBytes: sourceMeta.size,
    transferredBytes: 0,
    progress: 0,
    attempts: 0,
    idempotencyKey: params.idempotencyKey,
  });

  const jobIdStr = job._id.toString();
  const enqueued = await enqueueTransferJob({
    transferJobId: jobIdStr,
    ownerId: params.userId,
    workspaceId: params.workspaceId.toString(),
    idempotencyKey: params.idempotencyKey ?? jobIdStr,
    createdAt: new Date().toISOString(),
    priorityQueue: entitlements.features.priorityQueue,
  });

  await recordActivity({
    userId: params.userId,
    workspaceId: params.workspaceId,
    connectionId: srcConn._id,
    action: `transfer.${params.operation}.queued`,
    resourceType: "transfer",
    resourceId: jobIdStr,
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
  expectedWorkspaceId?: string,
  expectedOwnerId?: string,
): Promise<void> {
  await connectDB();
  if (!mongoose.isValidObjectId(transferJobId)) {
    throw new ValidationError("Invalid transfer job ID");
  }

  const filter: Record<string, unknown> = { _id: new mongoose.Types.ObjectId(transferJobId) };
  if (expectedWorkspaceId && mongoose.isValidObjectId(expectedWorkspaceId)) {
    filter.workspaceId = new mongoose.Types.ObjectId(expectedWorkspaceId);
  }
  if (expectedOwnerId) {
    filter.userId = expectedOwnerId;
  }

  const job = await TransferJobModel.findOne(filter);
  if (!job) {
    throw new NotFoundError("Transfer job not found");
  }

  if (job.status === "completed" || job.status === "cancelled") {
    return;
  }

  // Revalidate workspace and account status inside background worker before execution
  const [profile, workspace] = await Promise.all([
    UserProfileModel.findOne({ userId: job.userId }).lean(),
    WorkspaceModel.findOne({ _id: job.workspaceId, ownerId: job.userId }).lean(),
  ]);
  if (!profile || !workspace) {
    throw new NotFoundError("Workspace or account owner no longer exists");
  }
  assertActiveAccountAndWorkspace(profile, workspace);

  job.attempts += 1;
  job.startedAt = job.startedAt ?? new Date();
  job.error = undefined;
  await job.save();

  const srcConnId = job.sourceConnectionId.toString();
  const dstConnId = job.destinationConnectionId.toString();

  try {
    const { adapter: sourceAdapter } = await resolveOwnedConnectionAdapter(job.workspaceId, srcConnId);
    const { adapter: destinationAdapter } =
      srcConnId === dstConnId
        ? { adapter: sourceAdapter }
        : await resolveOwnedConnectionAdapter(job.workspaceId, dstConnId);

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
        if (update.verificationStatus !== undefined) {
          $set.verificationStatus = update.verificationStatus;
        }
        if (update.totalBytes !== undefined) $set.totalBytes = update.totalBytes;
        if (update.transferredBytes !== undefined) $set.transferredBytes = update.transferredBytes;
        if (update.progress !== undefined) $set.progress = update.progress;
        if (update.destinationFileId !== undefined) $set.destinationFileId = update.destinationFileId;
        if (update.partialCompletion !== undefined) $set.partialCompletion = update.partialCompletion;
        if (update.error !== undefined) $set.error = update.error;
        if (update.status === "completed" || update.status === "failed") {
          $set.completedAt = new Date();
        }
        await TransferJobModel.updateOne({ _id: job._id }, { $set });
      },
    });

    await upsertFilesIntoCache(
      job.userId,
      job.workspaceId,
      job.destinationConnectionId,
      [outcome.destinationFile],
    );
    if (job.operation === "move" && !outcome.partialCompletion) {
      await FileCacheModel.deleteOne({
        workspaceId: job.workspaceId,
        connectionId: job.sourceConnectionId,
        providerFileId: job.sourceFileId,
      });
    }

    const jobIdStr = job._id.toString();
    const bytesProcessed = outcome.destinationFile.size ?? job.totalBytes ?? 0;

    await Promise.all([
      recordUsage({
        ownerId: job.userId,
        workspaceId: job.workspaceId,
        metric: "transfer_jobs",
        amount: 1,
        source: `transfer.${job.operation}`,
        referenceId: `transfer_job:${jobIdStr}`,
      }),
      ...(bytesProcessed > 0
        ? [
            recordUsage({
              ownerId: job.userId,
              workspaceId: job.workspaceId,
              metric: "transfer_bytes_processed",
              amount: bytesProcessed,
              source: `transfer.${job.operation}`,
              referenceId: `transfer_bytes:${jobIdStr}`,
            }),
          ]
        : []),
      recordActivity({
        userId: job.userId,
        workspaceId: job.workspaceId,
        connectionId: job.destinationConnectionId,
        action: outcome.partialCompletion
          ? `transfer.${job.operation}.partial`
          : `transfer.${job.operation}.completed`,
        resourceType: "transfer",
        resourceId: jobIdStr,
        resourceName: job.destinationName ?? job.sourceFileName,
        status: outcome.partialCompletion ? "failure" : "success",
        details: outcome.warning ? { warning: outcome.warning } : undefined,
      }),
      createNotification({
        ownerId: job.userId,
        workspaceId: job.workspaceId,
        type: outcome.partialCompletion ? "transfer_partial" : "transfer_completed",
        title: outcome.partialCompletion
          ? `Partial move: ${job.sourceFileName}`
          : `Transfer completed: ${job.destinationName ?? job.sourceFileName}`,
        message: outcome.warning ?? `Your ${job.operation} transfer completed and passed verification.`,
        severity: outcome.partialCompletion ? "warning" : "success",
        actionUrl: "/transfers",
      }),
    ]);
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

    await Promise.all([
      recordActivity({
        userId: job.userId,
        workspaceId: job.workspaceId,
        connectionId: job.sourceConnectionId,
        action: `transfer.${job.operation}.failed`,
        resourceType: "transfer",
        resourceId: job._id.toString(),
        resourceName: job.sourceFileName,
        status: "failure",
        details: { message },
      }),
      createNotification({
        ownerId: job.userId,
        workspaceId: job.workspaceId,
        type: "transfer_failed",
        title: `Transfer failed: ${job.sourceFileName}`,
        message,
        severity: "error",
        actionUrl: "/transfers",
      }),
    ]);

    throw error;
  }
}

export async function listUserTransfers(params: {
  workspaceId: mongoose.Types.ObjectId;
  status?: TransferStatus;
  page?: number;
  pageSize?: number;
}) {
  await connectDB();
  const page = Math.max(params.page ?? 1, 1);
  const pageSize = Math.min(Math.max(params.pageSize ?? 50, 1), 100);

  const filter: Record<string, unknown> = { workspaceId: params.workspaceId };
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
    StorageConnectionModel.find({ workspaceId: params.workspaceId }).select("name").lean(),
  ]);

  const nameMap = new Map(connections.map((c) => [c._id.toString(), c.name]));

  return {
    transfers: docs.map((d) => serializeTransfer(d, nameMap)),
    total,
    page,
    pageSize,
  };
}

export async function getUserTransfer(
  workspaceId: mongoose.Types.ObjectId,
  transferId: string,
) {
  await connectDB();
  if (!mongoose.isValidObjectId(transferId)) {
    throw new ValidationError("Invalid transfer ID");
  }
  const doc = await TransferJobModel.findOne({ _id: transferId, workspaceId }).lean();
  if (!doc) {
    throw new NotFoundError("Transfer job not found");
  }
  const connections = await StorageConnectionModel.find({ workspaceId }).select("name").lean();
  const nameMap = new Map(connections.map((c) => [c._id.toString(), c.name]));
  return serializeTransfer(doc, nameMap);
}

export async function cancelUserTransfer(
  workspaceId: mongoose.Types.ObjectId,
  transferId: string,
) {
  await connectDB();
  if (!mongoose.isValidObjectId(transferId)) {
    throw new ValidationError("Invalid transfer ID");
  }
  const doc = await TransferJobModel.findOne({ _id: transferId, workspaceId });
  if (!doc) {
    throw new NotFoundError("Transfer job not found");
  }
  if (doc.status === "completed" || doc.status === "cancelled") {
    throw new ValidationError(`Cannot cancel transfer in "${doc.status}" state`);
  }

  doc.status = "cancelled";
  doc.completedAt = new Date();
  await doc.save();

  const connections = await StorageConnectionModel.find({ workspaceId }).select("name").lean();
  const nameMap = new Map(connections.map((c) => [c._id.toString(), c.name]));
  return serializeTransfer(doc, nameMap);
}

export async function retryUserTransfer(
  userId: string,
  workspaceId: mongoose.Types.ObjectId,
  transferId: string,
) {
  await connectDB();
  if (!mongoose.isValidObjectId(transferId)) {
    throw new ValidationError("Invalid transfer ID");
  }
  const doc = await TransferJobModel.findOne({ _id: transferId, workspaceId });
  if (!doc) {
    throw new NotFoundError("Transfer job not found");
  }
  if (doc.status !== "failed" && doc.status !== "cancelled") {
    throw new ValidationError("Only failed or cancelled transfers can be retried");
  }

  const entitlements = await checkEntitlement(
    workspaceId,
    "crossProviderTransfer",
    "cross-provider transfers",
  );
  await checkUsageLimit(workspaceId, "active_transfers", 1, userId);

  doc.status = "queued";
  doc.error = undefined;
  doc.progress = doc.partialCompletion ? 95 : 0;
  doc.completedAt = undefined;
  await doc.save();

  const idStr = doc._id.toString();
  const enqueued = await enqueueTransferJob({
    transferJobId: idStr,
    ownerId: userId,
    workspaceId: workspaceId.toString(),
    idempotencyKey: doc.idempotencyKey ?? idStr,
    createdAt: new Date().toISOString(),
    priorityQueue: entitlements.features.priorityQueue,
  });

  const connections = await StorageConnectionModel.find({ workspaceId }).select("name").lean();
  const nameMap = new Map(connections.map((c) => [c._id.toString(), c.name]));
  return { transfer: serializeTransfer(doc, nameMap), enqueued };
}

export async function deleteUserTransferRecord(
  workspaceId: mongoose.Types.ObjectId,
  transferId: string,
) {
  await connectDB();
  if (!mongoose.isValidObjectId(transferId)) {
    throw new ValidationError("Invalid transfer ID");
  }
  const doc = await TransferJobModel.findOne({ _id: transferId, workspaceId });
  if (!doc) {
    throw new NotFoundError("Transfer job not found");
  }
  if (["preparing", "transferring", "verifying"].includes(doc.status)) {
    throw new ValidationError("Cancel an active transfer before removing its record");
  }

  await TransferJobModel.deleteOne({ _id: doc._id, workspaceId });
  return { deleted: true, id: doc._id.toString() };
}
