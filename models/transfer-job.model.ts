import mongoose, { type Document, type Model, Schema } from "mongoose";

export type TransferStatus =
  | "queued"
  | "preparing"
  | "transferring"
  | "verifying"
  | "completed"
  | "failed"
  | "cancelled";

export type TransferVerificationStatus = "pending" | "verified" | "failed";

export interface TransferJobAttrs {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  sourceConnectionId: mongoose.Types.ObjectId;
  destinationConnectionId: mongoose.Types.ObjectId;
  sourceFileId: string;
  sourceFileName: string;
  destinationParentId?: string;
  destinationFileId?: string;
  destinationName?: string;
  operation: "copy" | "move";
  status: TransferStatus;
  verificationStatus?: TransferVerificationStatus;
  totalBytes?: number;
  transferredBytes: number;
  progress: number;
  attempts: number;
  partialCompletion?: boolean;
  error?: string;
  idempotencyKey?: string;
  startedAt?: Date;
  completedAt?: Date;
}

export interface TransferJobDocument extends TransferJobAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const TransferJobSchema = new Schema<TransferJobDocument>(
  {
    userId: { type: String, required: true, index: true },
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
      index: true,
    },
    sourceConnectionId: {
      type: Schema.Types.ObjectId,
      ref: "StorageConnection",
      required: true,
      index: true,
    },
    destinationConnectionId: {
      type: Schema.Types.ObjectId,
      ref: "StorageConnection",
      required: true,
      index: true,
    },
    sourceFileId: { type: String, required: true },
    sourceFileName: { type: String, required: true },
    destinationParentId: { type: String },
    destinationFileId: { type: String },
    destinationName: { type: String },
    operation: { type: String, required: true, enum: ["copy", "move"] },
    status: {
      type: String,
      required: true,
      enum: [
        "queued",
        "preparing",
        "transferring",
        "verifying",
        "completed",
        "failed",
        "cancelled",
      ],
      default: "queued",
      index: true,
    },
    verificationStatus: {
      type: String,
      enum: ["pending", "verified", "failed"],
      default: "pending",
    },
    totalBytes: { type: Number },
    transferredBytes: { type: Number, required: true, default: 0 },
    progress: { type: Number, required: true, default: 0, min: 0, max: 100 },
    attempts: { type: Number, required: true, default: 0 },
    partialCompletion: { type: Boolean, default: false },
    error: { type: String },
    idempotencyKey: { type: String },
    startedAt: { type: Date },
    completedAt: { type: Date },
  },
  {
    timestamps: true,
    collection: "transferJobs",
  },
);

TransferJobSchema.index({ workspaceId: 1, status: 1, createdAt: -1 });
TransferJobSchema.index({ workspaceId: 1, idempotencyKey: 1 }, { unique: true, sparse: true });

export const TransferJobModel: Model<TransferJobDocument> =
  mongoose.models.TransferJob ||
  mongoose.model<TransferJobDocument>("TransferJob", TransferJobSchema);
