import mongoose, { type Document, type Model, Schema } from "mongoose";
import type { UsageMetric } from "@/config/plans";

export interface UsageRecordAttrs {
  ownerId: string;
  workspaceId: mongoose.Types.ObjectId;
  metric: UsageMetric;
  quantity: number;
  periodStart: Date;
  periodEnd: Date;
  source: string;
  referenceId?: string | null;
}

export interface UsageRecordDocument extends UsageRecordAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
}

const UsageRecordSchema = new Schema<UsageRecordDocument>(
  {
    ownerId: { type: String, required: true, index: true },
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
      index: true,
    },
    metric: {
      type: String,
      required: true,
      enum: [
        "connections",
        "transfer_jobs",
        "transfer_bytes_processed",
        "file_operations",
        "sync_executions",
        "indexing_operations",
      ],
    },
    quantity: { type: Number, required: true, min: 0 },
    periodStart: { type: Date, required: true },
    periodEnd: { type: Date, required: true },
    source: { type: String, required: true },
    referenceId: { type: String, default: null },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: "usageRecords",
  },
);

UsageRecordSchema.index(
  { workspaceId: 1, metric: 1, referenceId: 1 },
  { unique: true, partialFilterExpression: { referenceId: { $type: "string" } } },
);
UsageRecordSchema.index({ workspaceId: 1, metric: 1, periodStart: 1 });
UsageRecordSchema.index({ workspaceId: 1, createdAt: -1 });

export const UsageRecordModel: Model<UsageRecordDocument> =
  mongoose.models.UsageRecord ||
  mongoose.model<UsageRecordDocument>("UsageRecord", UsageRecordSchema);
