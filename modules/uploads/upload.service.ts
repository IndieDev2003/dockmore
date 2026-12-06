import mongoose from "mongoose";
import { connectDB } from "@/lib/db/mongoose";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { UploadSessionModel } from "@/models/upload-session.model";
import { recordActivity } from "@/modules/activity/activity.service";
import { resolveOwnedConnectionAdapter } from "@/modules/connections/connection.service";
import {
  checkEntitlement,
  checkUsageLimit,
} from "@/modules/entitlements/entitlement.service";
import { recordRecentAccess, upsertFilesIntoCache } from "@/modules/files/file.service";
import { recordUsage } from "@/modules/usage/usage.service";
import type { CompletedPart, ProviderFile } from "@/providers/contracts/storage-provider";

const MAX_SERVER_UPLOAD_BYTES = 100 * 1024 * 1024;

export async function initUploadSession(params: {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  connectionId: string;
  parentId?: string;
  fileName: string;
  mimeType: string;
  size: number;
  multipart?: boolean;
}) {
  await checkEntitlement(params.workspaceId, "upload", "file uploads");
  await checkUsageLimit(params.workspaceId, "file_operations", 1, params.userId);

  const { connection, adapter } = await resolveOwnedConnectionAdapter(
    params.workspaceId,
    params.connectionId,
  );

  const init = await adapter.initUpload({
    parentId: params.parentId,
    fileName: params.fileName,
    mimeType: params.mimeType,
    size: params.size,
    multipart: params.multipart,
  });

  const session = await UploadSessionModel.create({
    userId: params.userId,
    workspaceId: params.workspaceId,
    connectionId: connection._id,
    providerFileId: init.providerFileId,
    parentId: params.parentId,
    fileName: params.fileName,
    mimeType: params.mimeType,
    size: params.size,
    strategy: init.strategy,
    multipartUploadId: init.multipartUploadId,
    status: "initiated",
    expiresAt: init.expiresAt,
  });

  return {
    uploadSessionId: session._id.toString(),
    strategy: init.strategy,
    providerFileId: init.providerFileId,
    uploadUrl: init.uploadUrl,
    multipartUploadId: init.multipartUploadId,
    partSizeBytes: init.partSizeBytes,
    totalParts: init.totalParts,
    expiresAt: init.expiresAt.toISOString(),
  };
}

export async function getMultipartPartUrl(params: {
  workspaceId: mongoose.Types.ObjectId;
  uploadSessionId: string;
  partNumber: number;
}) {
  await connectDB();
  if (!mongoose.isValidObjectId(params.uploadSessionId)) {
    throw new ValidationError("Invalid upload session ID");
  }

  const session = await UploadSessionModel.findOne({
    _id: params.uploadSessionId,
    workspaceId: params.workspaceId,
  });
  if (!session) {
    throw new NotFoundError("Upload session not found");
  }
  if (session.strategy !== "multipart" || !session.multipartUploadId) {
    throw new ValidationError("Upload session is not a multipart upload");
  }
  if (session.expiresAt < new Date()) {
    session.status = "expired";
    await session.save();
    throw new ValidationError("Upload session has expired");
  }

  const { adapter } = await resolveOwnedConnectionAdapter(
    params.workspaceId,
    session.connectionId.toString(),
  );
  if (!adapter.getMultipartPartUrl) {
    throw new ValidationError("Provider does not support multipart upload URLs");
  }

  if (session.status === "initiated") {
    session.status = "uploading";
    await session.save();
  }

  const part = await adapter.getMultipartPartUrl(
    session.providerFileId,
    session.multipartUploadId,
    params.partNumber,
  );
  return {
    partNumber: params.partNumber,
    url: part.url,
    expiresAt: part.expiresAt.toISOString(),
  };
}

export async function completeUploadSession(params: {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  uploadSessionId: string;
  parts?: CompletedPart[];
}): Promise<ProviderFile> {
  await connectDB();
  if (!mongoose.isValidObjectId(params.uploadSessionId)) {
    throw new ValidationError("Invalid upload session ID");
  }

  const session = await UploadSessionModel.findOne({
    _id: params.uploadSessionId,
    workspaceId: params.workspaceId,
  });
  if (!session) {
    throw new NotFoundError("Upload session not found");
  }
  if (session.status === "aborted" || session.status === "expired") {
    throw new ValidationError(`Upload session is ${session.status}`);
  }

  const { connection, adapter } = await resolveOwnedConnectionAdapter(
    params.workspaceId,
    session.connectionId.toString(),
  );

  let verifiedFile: ProviderFile;
  if (session.strategy === "multipart") {
    if (!session.multipartUploadId || !adapter.completeMultipartUpload) {
      throw new ValidationError("Multipart upload cannot be completed for this provider");
    }
    if (!params.parts || params.parts.length === 0) {
      throw new ValidationError("Completed multipart parts are required");
    }
    verifiedFile = await adapter.completeMultipartUpload(
      session.providerFileId,
      session.multipartUploadId,
      params.parts,
    );
  } else {
    verifiedFile = await adapter.getMetadata(session.providerFileId);
  }

  session.status = "completed";
  await session.save();

  await Promise.all([
    upsertFilesIntoCache(params.userId, params.workspaceId, connection._id, [verifiedFile]),
    recordRecentAccess({
      userId: params.userId,
      workspaceId: params.workspaceId,
      connectionId: connection._id,
      file: verifiedFile,
      action: "upload",
    }),
    recordUsage({
      ownerId: params.userId,
      workspaceId: params.workspaceId,
      metric: "file_operations",
      amount: 1,
      source: "file.upload",
      referenceId: `upload:${session._id.toString()}`,
    }),
    recordActivity({
      userId: params.userId,
      workspaceId: params.workspaceId,
      connectionId: connection._id,
      action: "file.upload",
      resourceType: "file",
      resourceId: verifiedFile.providerFileId,
      resourceName: verifiedFile.name,
      status: "success",
      details: { size: verifiedFile.size, strategy: session.strategy },
    }),
  ]);

  return verifiedFile;
}

export async function abortUploadSession(params: {
  workspaceId: mongoose.Types.ObjectId;
  uploadSessionId: string;
}): Promise<{ aborted: true }> {
  await connectDB();
  if (!mongoose.isValidObjectId(params.uploadSessionId)) {
    throw new ValidationError("Invalid upload session ID");
  }

  const session = await UploadSessionModel.findOne({
    _id: params.uploadSessionId,
    workspaceId: params.workspaceId,
  });
  if (!session) {
    throw new NotFoundError("Upload session not found");
  }

  if (session.strategy === "multipart" && session.multipartUploadId) {
    try {
      const { adapter } = await resolveOwnedConnectionAdapter(
        params.workspaceId,
        session.connectionId.toString(),
      );
      await adapter.abortMultipartUpload?.(session.providerFileId, session.multipartUploadId);
    } catch {
      // Best-effort abort on provider
    }
  }

  session.status = "aborted";
  await session.save();
  return { aborted: true };
}

export async function serverUploadFile(params: {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  connectionId: string;
  parentId?: string;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}): Promise<ProviderFile> {
  await checkEntitlement(params.workspaceId, "upload", "file uploads");
  await checkUsageLimit(params.workspaceId, "file_operations", 1, params.userId);

  if (params.buffer.length > MAX_SERVER_UPLOAD_BYTES) {
    throw new ValidationError(
      `Direct server uploads are limited to ${MAX_SERVER_UPLOAD_BYTES / (1024 * 1024)} MB. Use presigned/multipart upload for larger files.`,
    );
  }

  const { connection, adapter } = await resolveOwnedConnectionAdapter(
    params.workspaceId,
    params.connectionId,
  );

  const uploaded = await adapter.uploadStream({
    parentId: params.parentId,
    fileName: params.fileName,
    mimeType: params.mimeType,
    size: params.buffer.length,
    stream: params.buffer,
  });

  await Promise.all([
    upsertFilesIntoCache(params.userId, params.workspaceId, connection._id, [uploaded]),
    recordRecentAccess({
      userId: params.userId,
      workspaceId: params.workspaceId,
      connectionId: connection._id,
      file: uploaded,
      action: "upload",
    }),
    recordUsage({
      ownerId: params.userId,
      workspaceId: params.workspaceId,
      metric: "file_operations",
      amount: 1,
      source: "file.upload.server",
    }),
    recordActivity({
      userId: params.userId,
      workspaceId: params.workspaceId,
      connectionId: connection._id,
      action: "file.upload",
      resourceType: "file",
      resourceId: uploaded.providerFileId,
      resourceName: uploaded.name,
      status: "success",
      details: { size: uploaded.size, strategy: "server" },
    }),
  ]);

  return uploaded;
}
