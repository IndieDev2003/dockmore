import mongoose, { type Document, type Model, Schema } from "mongoose";

export type RecentAction = "view" | "preview" | "download" | "upload" | "rename";

export interface RecentFileAttrs {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  connectionId: mongoose.Types.ObjectId;
  providerFileId: string;
  name: string;
  isFolder: boolean;
  mimeType?: string;
  size?: number;
  parentId?: string;
  action: RecentAction;
  accessedAt: Date;
}

export interface RecentFileDocument extends RecentFileAttrs, Document {
  _id: mongoose.Types.ObjectId;
}

const RecentFileSchema = new Schema<RecentFileDocument>(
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
    providerFileId: { type: String, required: true },
    name: { type: String, required: true },
    isFolder: { type: Boolean, required: true, default: false },
    mimeType: { type: String },
    size: { type: Number },
    parentId: { type: String },
    action: {
      type: String,
      required: true,
      enum: ["view", "preview", "download", "upload", "rename"],
    },
    accessedAt: { type: Date, required: true, default: () => new Date(), index: true },
  },
  {
    timestamps: false,
    collection: "recentFiles",
  },
);

RecentFileSchema.index(
  { workspaceId: 1, connectionId: 1, providerFileId: 1 },
  { unique: true },
);
RecentFileSchema.index({ workspaceId: 1, accessedAt: -1 });

export const RecentFileModel: Model<RecentFileDocument> =
  mongoose.models.RecentFile ||
  mongoose.model<RecentFileDocument>("RecentFile", RecentFileSchema);
