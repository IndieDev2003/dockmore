import mongoose, { type Document, type Model, Schema } from "mongoose";

export type SyncJobStatus = "queued" | "running" | "completed" | "failed" | "cancelled";

export interface SyncJobAttrs {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  connectionId: mongoose.Types.ObjectId;
  mode: "manual" | "scheduled" | "event";
  status: SyncJobStatus;
  cursor?: string;
  filesProcessed: number;
  error?: string;
  startedAt?: Date;
  completedAt?: Date;
}

export interface SyncJobDocument extends SyncJobAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const SyncJobSchema = new Schema<SyncJobDocument>(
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
    mode: { type: String, required: true, enum: ["manual", "scheduled", "event"] },
    status: {
      type: String,
      required: true,
      enum: ["queued", "running", "completed", "failed", "cancelled"],
      default: "queued",
      index: true,
    },
    cursor: { type: String },
    filesProcessed: { type: Number, default: 0 },
    error: { type: String },
    startedAt: { type: Date },
    completedAt: { type: Date },
  },
  {
    timestamps: true,
    collection: "syncJobs",
  },
);

SyncJobSchema.index({ workspaceId: 1, connectionId: 1, createdAt: -1 });

export const SyncJobModel: Model<SyncJobDocument> =
  mongoose.models.SyncJob || mongoose.model<SyncJobDocument>("SyncJob", SyncJobSchema);
