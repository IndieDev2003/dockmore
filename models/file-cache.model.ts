import mongoose, { type Document, type Model, Schema } from "mongoose";

export interface FileCacheAttrs {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  connectionId: mongoose.Types.ObjectId;
  providerFileId: string;
  parentId?: string;
  name: string;
  mimeType?: string;
  size?: number;
  isFolder: boolean;
  providerCreatedAt?: Date;
  modifiedAt?: Date;
  webUrl?: string;
  thumbnailUrl?: string;
  etag?: string;
  checksum?: string;
  trashed: boolean;
  cachedAt: Date;
}

export interface FileCacheDocument extends FileCacheAttrs, Document {
  _id: mongoose.Types.ObjectId;
}

const FileCacheSchema = new Schema<FileCacheDocument>(
  {
    userId: { type: String, required: true, index: true },
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
      index: true,
    },
    connectionId: {
      type: Schema.Types.ObjectId,
      ref: "StorageConnection",
      required: true,
      index: true,
    },
    providerFileId: { type: String, required: true, index: true },
    parentId: { type: String, index: true },
    name: { type: String, required: true },
    mimeType: { type: String },
    size: { type: Number },
    isFolder: { type: Boolean, required: true, default: false },
    providerCreatedAt: { type: Date },
    modifiedAt: { type: Date, index: true },
    webUrl: { type: String },
    thumbnailUrl: { type: String },
    etag: { type: String },
    checksum: { type: String },
    trashed: { type: Boolean, required: true, default: false },
    cachedAt: { type: Date, required: true, default: () => new Date() },
  },
  {
    timestamps: false,
    collection: "filesCache",
  },
);

FileCacheSchema.index({ workspaceId: 1, connectionId: 1, providerFileId: 1 }, { unique: true });
FileCacheSchema.index({ workspaceId: 1, connectionId: 1, parentId: 1 });
FileCacheSchema.index({ workspaceId: 1, trashed: 1, modifiedAt: -1 });
FileCacheSchema.index({ workspaceId: 1, name: 1 });

export const FileCacheModel: Model<FileCacheDocument> =
  mongoose.models.FileCache || mongoose.model<FileCacheDocument>("FileCache", FileCacheSchema);
