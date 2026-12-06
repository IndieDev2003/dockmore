import mongoose from "mongoose";
import { connectDB } from "@/lib/db/mongoose";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { FavoriteModel } from "@/models/favorite.model";
import { StorageConnectionModel } from "@/models/storage-connection.model";

export async function listFavorites(userId: string) {
  await connectDB();
  const [favorites, connections] = await Promise.all([
    FavoriteModel.find({ userId }).sort({ createdAt: -1 }).limit(200).lean(),
    StorageConnectionModel.find({ userId, status: { $ne: "disconnected" } }).lean(),
  ]);

  const connMap = new Map(connections.map((c) => [c._id.toString(), c]));

  return favorites
    .filter((f) => connMap.has(f.connectionId.toString()))
    .map((f) => {
      const connIdStr = f.connectionId.toString();
      const conn = connMap.get(connIdStr);
      return {
        id: `${connIdStr}::${f.providerFileId}`,
        favoriteId: f._id.toString(),
        connectionId: connIdStr,
        connectionName: conn?.name ?? "Unknown Storage",
        provider: conn?.provider ?? "s3",
        providerPreset:
          typeof conn?.providerConfig?.preset === "string" ? conn.providerConfig.preset : undefined,
        providerFileId: f.providerFileId,
        name: f.name,
        isFolder: f.isFolder,
        mimeType: f.mimeType,
        size: f.size,
        parentId: f.parentId,
        isFavorite: true,
        favoritedAt: f.createdAt.toISOString(),
      };
    });
}

export async function toggleFavorite(params: {
  userId: string;
  connectionId: string;
  providerFileId: string;
  name: string;
  isFolder: boolean;
  mimeType?: string;
  size?: number;
  parentId?: string;
}): Promise<{ isFavorite: boolean }> {
  await connectDB();
  if (!mongoose.isValidObjectId(params.connectionId)) {
    throw new ValidationError("Invalid connection ID");
  }
  const connId = new mongoose.Types.ObjectId(params.connectionId);

  const owned = await StorageConnectionModel.exists({
    _id: connId,
    userId: params.userId,
    status: { $ne: "disconnected" },
  });
  if (!owned) {
    throw new NotFoundError("Storage connection not found");
  }

  const existing = await FavoriteModel.findOne({
    userId: params.userId,
    connectionId: connId,
    providerFileId: params.providerFileId,
  });

  if (existing) {
    await FavoriteModel.deleteOne({ _id: existing._id });
    return { isFavorite: false };
  }

  await FavoriteModel.create({
    userId: params.userId,
    connectionId: connId,
    providerFileId: params.providerFileId,
    name: params.name,
    isFolder: params.isFolder,
    mimeType: params.mimeType,
    size: params.size,
    parentId: params.parentId,
  });

  return { isFavorite: true };
}
