import mongoose from "mongoose";
import { connectDB } from "@/lib/db/mongoose";
import { ValidationError } from "@/lib/errors";
import type { ProviderType } from "@/lib/validation/schemas";
import { FavoriteModel } from "@/models/favorite.model";
import { FileCacheModel } from "@/models/file-cache.model";
import { StorageConnectionModel } from "@/models/storage-connection.model";
import { checkEntitlement } from "@/modules/entitlements/entitlement.service";
import type { ExplorerFileItem } from "@/modules/files/file.service";

export interface SearchIndexedParams {
  workspaceId: mongoose.Types.ObjectId;
  q?: string;
  connectionId?: string;
  provider?: ProviderType;
  type?: "all" | "folder" | "image" | "pdf" | "text" | "audio" | "video" | "other";
  minSize?: number;
  maxSize?: number;
  modifiedAfter?: string;
  modifiedBefore?: string;
  page?: number;
  pageSize?: number;
}

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function searchIndexedFiles(params: SearchIndexedParams) {
  await connectDB();
  await checkEntitlement(params.workspaceId, "searchEnabled", "Unified Search");

  const hasAdvancedFilters =
    params.minSize !== undefined ||
    params.maxSize !== undefined ||
    Boolean(params.modifiedAfter) ||
    Boolean(params.modifiedBefore);

  if (hasAdvancedFilters) {
    await checkEntitlement(
      params.workspaceId,
      "advancedSearchEnabled",
      "Advanced Search Filters (size and date ranges)",
    );
  }

  const page = Math.max(params.page ?? 1, 1);
  const pageSize = Math.min(Math.max(params.pageSize ?? 50, 1), 100);

  const connFilter: Record<string, unknown> = {
    workspaceId: params.workspaceId,
    status: { $ne: "disconnected" },
  };
  if (params.provider) {
    connFilter.provider = params.provider;
  }
  if (params.connectionId) {
    if (!mongoose.isValidObjectId(params.connectionId)) {
      throw new ValidationError("Invalid connectionId filter");
    }
    connFilter._id = new mongoose.Types.ObjectId(params.connectionId);
  }

  const connections = await StorageConnectionModel.find(connFilter).lean();
  const connMap = new Map(connections.map((c) => [c._id.toString(), c]));
  const connIds = connections.map((c) => c._id);

  if (connIds.length === 0) {
    return {
      items: [] as ExplorerFileItem[],
      total: 0,
      page,
      pageSize,
      source: "indexed_cache" as const,
      freshness: {
        lastSyncedAt: null as string | null,
        indexedConnections: 0,
        note: "Search queries DockMore's indexed metadata cache. Sync a connection to refresh results.",
      },
    };
  }

  const query: Record<string, unknown> = {
    workspaceId: params.workspaceId,
    connectionId: { $in: connIds },
    trashed: false,
  };

  if (params.q && params.q.trim().length > 0) {
    query.name = { $regex: escapeRegex(params.q.trim()), $options: "i" };
  }

  switch (params.type) {
    case "folder":
      query.isFolder = true;
      break;
    case "image":
      query.isFolder = false;
      query.mimeType = { $regex: "^image/", $options: "i" };
      break;
    case "pdf":
      query.isFolder = false;
      query.mimeType = "application/pdf";
      break;
    case "text":
      query.isFolder = false;
      query.mimeType = { $regex: "^(text/|application/json|application/xml)", $options: "i" };
      break;
    case "audio":
      query.isFolder = false;
      query.mimeType = { $regex: "^audio/", $options: "i" };
      break;
    case "video":
      query.isFolder = false;
      query.mimeType = { $regex: "^video/", $options: "i" };
      break;
    case "other":
      query.isFolder = false;
      query.mimeType = {
        $not: /^(image\/|audio\/|video\/|text\/|application\/pdf|application\/json|application\/xml)/i,
      };
      break;
    default:
      break;
  }

  if (params.minSize !== undefined || params.maxSize !== undefined) {
    const sizeFilter: Record<string, number> = {};
    if (params.minSize !== undefined) sizeFilter.$gte = params.minSize;
    if (params.maxSize !== undefined) sizeFilter.$lte = params.maxSize;
    query.size = sizeFilter;
  }

  if (params.modifiedAfter || params.modifiedBefore) {
    const modFilter: Record<string, Date> = {};
    if (params.modifiedAfter) modFilter.$gte = new Date(params.modifiedAfter);
    if (params.modifiedBefore) modFilter.$lte = new Date(params.modifiedBefore);
    query.modifiedAt = modFilter;
  }

  const [docs, total, favDocs] = await Promise.all([
    FileCacheModel.find(query)
      .sort({ isFolder: -1, modifiedAt: -1, name: 1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .lean(),
    FileCacheModel.countDocuments(query),
    FavoriteModel.find({
      workspaceId: params.workspaceId,
      connectionId: { $in: connIds },
    })
      .select("connectionId providerFileId")
      .lean(),
  ]);

  const favKeySet = new Set(favDocs.map((f) => `${f.connectionId.toString()}::${f.providerFileId}`));

  const items: ExplorerFileItem[] = docs.map((doc) => {
    const connIdStr = doc.connectionId.toString();
    const conn = connMap.get(connIdStr);
    const preset =
      typeof conn?.providerConfig?.preset === "string"
        ? conn.providerConfig.preset
        : undefined;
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

  const syncDates = connections
    .map((c) => c.lastSyncedAt)
    .filter((d): d is Date => d instanceof Date)
    .sort((a, b) => b.getTime() - a.getTime());

  return {
    items,
    total,
    page,
    pageSize,
    source: "indexed_cache" as const,
    freshness: {
      lastSyncedAt: syncDates[0]?.toISOString() ?? null,
      indexedConnections: connections.length,
      note: "Results are served from DockMore's indexed metadata cache and may not reflect unindexed external changes.",
    },
  };
}
