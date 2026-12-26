import type mongoose from "mongoose";
import { connectDB } from "@/lib/db/mongoose";
import { ValidationError } from "@/lib/errors";
import { getPreviewKind } from "@/lib/utils/format";
import { isAllowedProviderThumbnailUrl, MAX_THUMBNAIL_BYTES } from "@/lib/utils/thumbnail";
import type { ProviderType } from "@/lib/validation/schemas";
import { FavoriteModel } from "@/models/favorite.model";
import { FileCacheModel } from "@/models/file-cache.model";
import { RecentFileModel } from "@/models/recent-file.model";
import { StorageConnectionModel } from "@/models/storage-connection.model";
import { recordActivity } from "@/modules/activity/activity.service";
import { resolveOwnedConnectionAdapter } from "@/modules/connections/connection.service";
import { checkEntitlement, checkUsageLimit } from "@/modules/entitlements/entitlement.service";
import { recordUsage } from "@/modules/usage/usage.service";
import type { DownloadAccessResult, ProviderFile } from "@/providers/contracts/storage-provider";
import { assertCapability } from "@/providers/registry";

export interface ExplorerFileItem {
  id: string;
  connectionId: string;
  connectionName: string;
  provider: ProviderType;
  providerPreset?: string;
  providerFileId: string;
  parentId?: string;
  name: string;
  mimeType?: string;
  size?: number;
  isFolder: boolean;
  createdAt?: string;
  modifiedAt?: string;
  webUrl?: string;
  thumbnailUrl?: string;
  etag?: string;
  checksum?: string;
  isFavorite: boolean;
  cachedAt?: string;
}

export async function upsertFilesIntoCache(
  userId: string,
  workspaceId: mongoose.Types.ObjectId,
  connectionId: mongoose.Types.ObjectId,
  items: ProviderFile[],
): Promise<void> {
  if (items.length === 0) return;
  const now = new Date();
  const operations = items.map((item) => ({
    updateOne: {
      filter: { workspaceId, connectionId, providerFileId: item.providerFileId },
      update: {
        $set: {
          userId,
          workspaceId,
          connectionId,
          providerFileId: item.providerFileId,
          parentId: item.parentId,
          name: item.name,
          mimeType: item.mimeType,
          size: item.size,
          isFolder: item.isFolder,
          providerCreatedAt: item.createdAt,
          modifiedAt: item.modifiedAt,
          webUrl: item.webUrl,
          thumbnailUrl: item.thumbnailUrl,
          etag: item.etag,
          checksum: item.checksum,
          trashed: Boolean(item.trashed),
          cachedAt: now,
        },
      },
      upsert: true,
    },
  }));

  await FileCacheModel.bulkWrite(operations, { ordered: false });
}

export async function recordRecentAccess(params: {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  connectionId: mongoose.Types.ObjectId;
  file: Pick<
    ProviderFile,
    "providerFileId" | "name" | "isFolder" | "mimeType" | "size" | "parentId"
  >;
  action: "view" | "preview" | "download" | "upload" | "rename";
}): Promise<void> {
  await RecentFileModel.updateOne(
    {
      workspaceId: params.workspaceId,
      connectionId: params.connectionId,
      providerFileId: params.file.providerFileId,
    },
    {
      $set: {
        userId: params.userId,
        workspaceId: params.workspaceId,
        name: params.file.name,
        isFolder: params.file.isFolder,
        mimeType: params.file.mimeType,
        size: params.file.size,
        parentId: params.file.parentId,
        action: params.action,
        accessedAt: new Date(),
      },
    },
    { upsert: true },
  );
}

export async function listConnectionFiles(params: {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  connectionId: string;
  parentId?: string;
  pageToken?: string;
  pageSize?: number;
}): Promise<{
  items: ExplorerFileItem[];
  nextPageToken?: string;
  source: "live";
  connection: {
    id: string;
    name: string;
    provider: ProviderType;
    capabilities: Record<string, boolean>;
  };
}> {
  const { connection, adapter } = await resolveOwnedConnectionAdapter(
    params.workspaceId,
    params.connectionId,
  );

  const result = await adapter.listFiles({
    parentId: params.parentId,
    pageToken: params.pageToken,
    pageSize: params.pageSize ?? 100,
  });

  await upsertFilesIntoCache(params.userId, params.workspaceId, connection._id, result.items);

  const fileIds = result.items.map((item) => item.providerFileId);
  const favorites = await FavoriteModel.find({
    workspaceId: params.workspaceId,
    connectionId: connection._id,
    providerFileId: { $in: fileIds },
  })
    .select("providerFileId")
    .lean();
  const favSet = new Set(favorites.map((f) => f.providerFileId));

  const connIdStr = connection._id.toString();
  const preset =
    typeof connection.providerConfig?.preset === "string"
      ? connection.providerConfig.preset
      : undefined;

  const items: ExplorerFileItem[] = result.items.map((item) => ({
    id: `${connIdStr}::${item.providerFileId}`,
    connectionId: connIdStr,
    connectionName: connection.name,
    provider: connection.provider,
    providerPreset: preset,
    providerFileId: item.providerFileId,
    parentId: item.parentId,
    name: item.name,
    mimeType: item.mimeType,
    size: item.size,
    isFolder: item.isFolder,
    createdAt: item.createdAt?.toISOString(),
    modifiedAt: item.modifiedAt?.toISOString(),
    webUrl: item.webUrl,
    thumbnailUrl: item.thumbnailUrl,
    etag: item.etag,
    checksum: item.checksum,
    isFavorite: favSet.has(item.providerFileId),
    cachedAt: new Date().toISOString(),
  }));

  return {
    items,
    nextPageToken: result.nextPageToken,
    source: "live",
    connection: {
      id: connIdStr,
      name: connection.name,
      provider: connection.provider,
      capabilities: connection.capabilities as unknown as Record<string, boolean>,
    },
  };
}

export async function listAllIndexedFiles(params: {
  workspaceId: mongoose.Types.ObjectId;
  provider?: ProviderType;
  type?: "all" | "folder" | "file";
  sortBy?: "name" | "modifiedAt" | "size";
  sortDir?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}): Promise<{
  items: ExplorerFileItem[];
  total: number;
  page: number;
  pageSize: number;
  source: "indexed_cache";
  lastCachedAt?: string;
}> {
  await connectDB();
  await checkEntitlement(params.workspaceId, "unifiedExplorer", "Unified Explorer");

  const page = Math.max(params.page ?? 1, 1);
  const pageSize = Math.min(Math.max(params.pageSize ?? 50, 1), 100);

  const connectionFilter: Record<string, unknown> = {
    workspaceId: params.workspaceId,
    status: { $ne: "disconnected" },
  };
  if (params.provider) {
    connectionFilter.provider = params.provider;
  }

  const connections = await StorageConnectionModel.find(connectionFilter).lean();
  const connMap = new Map(connections.map((c) => [c._id.toString(), c]));
  const connIds = connections.map((c) => c._id);

  if (connIds.length === 0) {
    return {
      items: [],
      total: 0,
      page,
      pageSize,
      source: "indexed_cache",
    };
  }

  const query: Record<string, unknown> = {
    workspaceId: params.workspaceId,
    connectionId: { $in: connIds },
    trashed: false,
  };

  if (params.type === "folder") {
    query.isFolder = true;
  } else if (params.type === "file") {
    query.isFolder = false;
  }

  const sortField = params.sortBy ?? "modifiedAt";
  const sortDir = params.sortDir === "asc" ? 1 : -1;
  const sortSpec: Record<string, 1 | -1> = {
    isFolder: -1,
    [sortField]: sortDir,
  };

  const [docs, total, latestDoc] = await Promise.all([
    FileCacheModel.find(query)
      .sort(sortSpec)
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .lean(),
    FileCacheModel.countDocuments(query),
    FileCacheModel.findOne({ workspaceId: params.workspaceId, connectionId: { $in: connIds } })
      .sort({ cachedAt: -1 })
      .select("cachedAt")
      .lean(),
  ]);

  const favDocs = await FavoriteModel.find({
    workspaceId: params.workspaceId,
    connectionId: { $in: connIds },
  })
    .select("connectionId providerFileId")
    .lean();
  const favKeySet = new Set(
    favDocs.map((f) => `${f.connectionId.toString()}::${f.providerFileId}`),
  );

  const items: ExplorerFileItem[] = docs.map((doc) => {
    const connIdStr = doc.connectionId.toString();
    const conn = connMap.get(connIdStr);
    const preset =
      typeof conn?.providerConfig?.preset === "string" ? conn.providerConfig.preset : undefined;
    const compositeId = `${connIdStr}::${doc.providerFileId}`;

    return {
      id: compositeId,
      connectionId: connIdStr,
      connectionName: conn?.name ?? "Unknown Storage",
      provider: conn?.provider ?? "s3",
      providerPreset: preset,
      providerFileId: doc.providerFileId,
      parentId: doc.parentId,
      name: doc.name,
      mimeType: doc.mimeType,
      size: doc.size,
      isFolder: doc.isFolder,
      createdAt: doc.providerCreatedAt?.toISOString(),
      modifiedAt: doc.modifiedAt?.toISOString(),
      webUrl: doc.webUrl,
      thumbnailUrl: doc.thumbnailUrl,
      etag: doc.etag,
      checksum: doc.checksum,
      isFavorite: favKeySet.has(compositeId),
      cachedAt: doc.cachedAt?.toISOString(),
    };
  });

  return {
    items,
    total,
    page,
    pageSize,
    source: "indexed_cache",
    lastCachedAt: latestDoc?.cachedAt?.toISOString(),
  };
}

export async function getFileMetadata(params: {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  connectionId: string;
  providerFileId: string;
}): Promise<ExplorerFileItem> {
  const { connection, adapter } = await resolveOwnedConnectionAdapter(
    params.workspaceId,
    params.connectionId,
  );
  const meta = await adapter.getMetadata(params.providerFileId);
  await upsertFilesIntoCache(params.userId, params.workspaceId, connection._id, [meta]);

  const fav = await FavoriteModel.exists({
    workspaceId: params.workspaceId,
    connectionId: connection._id,
    providerFileId: meta.providerFileId,
  });

  const connIdStr = connection._id.toString();
  const preset =
    typeof connection.providerConfig?.preset === "string"
      ? connection.providerConfig.preset
      : undefined;

  return {
    id: `${connIdStr}::${meta.providerFileId}`,
    connectionId: connIdStr,
    connectionName: connection.name,
    provider: connection.provider,
    providerPreset: preset,
    providerFileId: meta.providerFileId,
    parentId: meta.parentId,
    name: meta.name,
    mimeType: meta.mimeType,
    size: meta.size,
    isFolder: meta.isFolder,
    createdAt: meta.createdAt?.toISOString(),
    modifiedAt: meta.modifiedAt?.toISOString(),
    webUrl: meta.webUrl,
    thumbnailUrl: meta.thumbnailUrl,
    etag: meta.etag,
    checksum: meta.checksum,
    isFavorite: Boolean(fav),
    cachedAt: new Date().toISOString(),
  };
}

export async function getFileDownload(params: {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  connectionId: string;
  providerFileId: string;
  inline?: boolean;
}): Promise<{ access: DownloadAccessResult; metadata: ProviderFile }> {
  await checkEntitlement(params.workspaceId, "download", "file downloads");

  const { connection, adapter } = await resolveOwnedConnectionAdapter(
    params.workspaceId,
    params.connectionId,
  );
  const metadata = await adapter.getMetadata(params.providerFileId);
  if (metadata.isFolder) {
    throw new ValidationError("Folders cannot be downloaded directly");
  }

  const access = await adapter.getDownloadAccess(params.providerFileId, params.inline);

  await Promise.all([
    recordRecentAccess({
      userId: params.userId,
      workspaceId: params.workspaceId,
      connectionId: connection._id,
      file: metadata,
      action: params.inline ? "preview" : "download",
    }),
    recordActivity({
      userId: params.userId,
      workspaceId: params.workspaceId,
      connectionId: connection._id,
      action: params.inline ? "file.preview" : "file.download",
      resourceType: "file",
      resourceId: metadata.providerFileId,
      resourceName: metadata.name,
      status: "success",
    }),
  ]);

  return { access, metadata };
}

export type FileThumbnailResult =
  | { available: false }
  | { available: true; mode: "presigned_url"; url: string; mimeType: string; name: string }
  | {
      available: true;
      mode: "proxy_response";
      body: ReadableStream<Uint8Array>;
      mimeType: string;
      name: string;
    }
  | {
      available: true;
      mode: "stream";
      streamResult: NonNullable<DownloadAccessResult["streamResult"]>;
      mimeType: string;
      name: string;
    };

export async function getFileThumbnail(params: {
  workspaceId: mongoose.Types.ObjectId;
  connectionId: string;
  providerFileId: string;
}): Promise<FileThumbnailResult> {
  await checkEntitlement(params.workspaceId, "download", "file thumbnails");

  const { connection, adapter } = await resolveOwnedConnectionAdapter(
    params.workspaceId,
    params.connectionId,
  );

  const cached = await FileCacheModel.findOne({
    workspaceId: params.workspaceId,
    connectionId: connection._id,
    providerFileId: params.providerFileId,
  })
    .select("name mimeType size isFolder thumbnailUrl")
    .lean();

  const meta = cached ?? (await adapter.getMetadata(params.providerFileId).catch(() => null));

  if (!meta || meta.isFolder) {
    return { available: false };
  }

  const name = meta.name;
  const mimeType = meta.mimeType;
  const size = meta.size;
  const thumbnailUrl = meta.thumbnailUrl;

  if (
    connection.provider === "google_drive" &&
    thumbnailUrl &&
    isAllowedProviderThumbnailUrl(thumbnailUrl)
  ) {
    try {
      const res = await fetch(thumbnailUrl, {
        method: "GET",
        redirect: "error",
        signal: AbortSignal.timeout(8_000),
      });
      const contentType = res.headers.get("content-type")?.toLowerCase() ?? "";
      if (res.ok && res.body && contentType.startsWith("image/")) {
        return {
          available: true,
          mode: "proxy_response",
          body: res.body,
          mimeType: contentType,
          name,
        };
      }
    } catch {
      // Fall through to standard image thumbnail streaming
    }
  }

  if (getPreviewKind(mimeType, name) !== "image") {
    return { available: false };
  }

  if (size !== undefined && size > MAX_THUMBNAIL_BYTES) {
    return { available: false };
  }

  const access = await adapter.getDownloadAccess(params.providerFileId, true);

  if (access.mode === "presigned_url" && access.url) {
    return {
      available: true,
      mode: "presigned_url",
      url: access.url,
      mimeType: mimeType || "application/octet-stream",
      name,
    };
  }

  if (access.mode === "stream" && access.streamResult) {
    return {
      available: true,
      mode: "stream",
      streamResult: access.streamResult,
      mimeType: access.streamResult.mimeType || mimeType || "application/octet-stream",
      name,
    };
  }

  return { available: false };
}

export async function createFolder(params: {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  connectionId: string;
  parentId?: string;
  name: string;
}): Promise<ProviderFile> {
  await checkUsageLimit(params.workspaceId, "file_operations", 1, params.userId);

  const { connection, adapter } = await resolveOwnedConnectionAdapter(
    params.workspaceId,
    params.connectionId,
  );
  assertCapability(adapter.capabilities, "supportsFolders", "creating folders");

  const folder = await adapter.createFolder(params.name, params.parentId);
  await upsertFilesIntoCache(params.userId, params.workspaceId, connection._id, [folder]);

  await Promise.all([
    recordUsage({
      ownerId: params.userId,
      workspaceId: params.workspaceId,
      metric: "file_operations",
      amount: 1,
      source: "folder.create",
    }),
    recordActivity({
      userId: params.userId,
      workspaceId: params.workspaceId,
      connectionId: connection._id,
      action: "folder.create",
      resourceType: "folder",
      resourceId: folder.providerFileId,
      resourceName: folder.name,
      status: "success",
    }),
  ]);

  return folder;
}

export async function renameItem(params: {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  connectionId: string;
  providerFileId: string;
  newName: string;
}): Promise<ProviderFile> {
  await checkUsageLimit(params.workspaceId, "file_operations", 1, params.userId);

  const { connection, adapter } = await resolveOwnedConnectionAdapter(
    params.workspaceId,
    params.connectionId,
  );

  const renamed = await adapter.renameItem(params.providerFileId, params.newName);

  if (renamed.providerFileId !== params.providerFileId) {
    await FileCacheModel.deleteOne({
      workspaceId: params.workspaceId,
      connectionId: connection._id,
      providerFileId: params.providerFileId,
    });
  }
  await upsertFilesIntoCache(params.userId, params.workspaceId, connection._id, [renamed]);

  await Promise.all([
    FavoriteModel.updateOne(
      {
        workspaceId: params.workspaceId,
        connectionId: connection._id,
        providerFileId: params.providerFileId,
      },
      {
        $set: {
          providerFileId: renamed.providerFileId,
          name: renamed.name,
        },
      },
    ),
    recordRecentAccess({
      userId: params.userId,
      workspaceId: params.workspaceId,
      connectionId: connection._id,
      file: renamed,
      action: "rename",
    }),
    recordUsage({
      ownerId: params.userId,
      workspaceId: params.workspaceId,
      metric: "file_operations",
      amount: 1,
      source: "file.rename",
    }),
    recordActivity({
      userId: params.userId,
      workspaceId: params.workspaceId,
      connectionId: connection._id,
      action: renamed.isFolder ? "folder.rename" : "file.rename",
      resourceType: renamed.isFolder ? "folder" : "file",
      resourceId: renamed.providerFileId,
      resourceName: renamed.name,
      status: "success",
      details: { previousId: params.providerFileId },
    }),
  ]);

  return renamed;
}

export async function deleteItem(params: {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  connectionId: string;
  providerFileId: string;
}): Promise<void> {
  await checkUsageLimit(params.workspaceId, "file_operations", 1, params.userId);

  const { connection, adapter } = await resolveOwnedConnectionAdapter(
    params.workspaceId,
    params.connectionId,
  );

  let itemName = params.providerFileId;
  let isFolder = params.providerFileId.endsWith("/");
  try {
    const meta = await adapter.getMetadata(params.providerFileId);
    itemName = meta.name;
    isFolder = meta.isFolder;
  } catch {
    // Proceed with delete attempt even if metadata lookup fails
  }

  await adapter.deleteItem(params.providerFileId);

  const cacheFilter: Record<string, unknown> = {
    workspaceId: params.workspaceId,
    connectionId: connection._id,
  };
  if (isFolder && (connection.provider === "s3" || connection.provider === "dropbox")) {
    const escapedPrefix = params.providerFileId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cacheFilter.providerFileId =
      connection.provider === "dropbox"
        ? { $regex: `^${escapedPrefix}(?:/|$)` }
        : { $regex: `^${escapedPrefix}` };
  } else if (isFolder) {
    cacheFilter.$or = [
      { providerFileId: params.providerFileId },
      { parentId: params.providerFileId },
    ];
  } else {
    cacheFilter.providerFileId = params.providerFileId;
  }

  await Promise.all([
    FileCacheModel.deleteMany(cacheFilter),
    FavoriteModel.deleteMany({
      workspaceId: params.workspaceId,
      connectionId: connection._id,
      providerFileId: params.providerFileId,
    }),
    RecentFileModel.deleteMany({
      workspaceId: params.workspaceId,
      connectionId: connection._id,
      providerFileId: params.providerFileId,
    }),
    recordUsage({
      ownerId: params.userId,
      workspaceId: params.workspaceId,
      metric: "file_operations",
      amount: 1,
      source: isFolder ? "folder.delete" : "file.delete",
    }),
    recordActivity({
      userId: params.userId,
      workspaceId: params.workspaceId,
      connectionId: connection._id,
      action: isFolder ? "folder.delete" : "file.delete",
      resourceType: isFolder ? "folder" : "file",
      resourceId: params.providerFileId,
      resourceName: itemName,
      status: "success",
    }),
  ]);
}

export async function bulkDeleteItems(params: {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  items: Array<{ connectionId: string; providerFileId: string }>;
}): Promise<{
  results: Array<{
    connectionId: string;
    providerFileId: string;
    ok: boolean;
    error?: string;
  }>;
  succeeded: number;
  failed: number;
}> {
  await checkUsageLimit(params.workspaceId, "file_operations", params.items.length, params.userId);

  const results: Array<{
    connectionId: string;
    providerFileId: string;
    ok: boolean;
    error?: string;
  }> = [];

  for (const item of params.items) {
    try {
      await deleteItem({
        userId: params.userId,
        workspaceId: params.workspaceId,
        connectionId: item.connectionId,
        providerFileId: item.providerFileId,
      });
      results.push({ ...item, ok: true });
    } catch (error) {
      results.push({
        ...item,
        ok: false,
        error: error instanceof Error ? error.message : "Delete failed",
      });
    }
  }

  const succeeded = results.filter((r) => r.ok).length;
  return {
    results,
    succeeded,
    failed: results.length - succeeded,
  };
}
