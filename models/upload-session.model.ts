import mongoose, { type Document, type Model, Schema } from "mongoose";

export type UploadSessionStatus =
  | "initiated"
  | "uploading"
  | "completed"
  | "aborted"
  | "expired"
  | "failed";

export interface UploadSessionAttrs {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  connectionId: mongoose.Types.ObjectId;
  providerFileId: string;
  parentId?: string;
  fileName: string;
  mimeType: string;
  size: number;
  strategy: "presigned" | "multipart" | "server";
  multipartUploadId?: string;
  status: UploadSessionStatus;
  expiresAt: Date;
}

export interface UploadSessionDocument extends UploadSessionAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const UploadSessionSchema = new Schema<UploadSessionDocument>(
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
    parentId: { type: String },
    fileName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    strategy: { type: String, required: true, enum: ["presigned", "multipart", "server"] },
    multipartUploadId: { type: String },
    status: {
      type: String,
      required: true,
      enum: ["initiated", "uploading", "completed", "aborted", "expired", "failed"],
      default: "initiated",
      index: true,
    },
    expiresAt: { type: Date, required: true, index: true },
  },
  {
    timestamps: true,
    collection: "uploadSessions",
  },
);

UploadSessionSchema.index({ workspaceId: 1, connectionId: 1, status: 1 });

export const UploadSessionModel: Model<UploadSessionDocument> =
  mongoose.models.UploadSession ||
  mongoose.model<UploadSessionDocument>("UploadSession", UploadSessionSchema);
