import mongoose, { type Document, type Model, Schema } from "mongoose";
import type { UsageMetric } from "@/config/plans";

export interface UsageAggregationAttrs {
  ownerId: string;
  workspaceId: mongoose.Types.ObjectId;
  metric: UsageMetric;
  periodStart: Date;
  periodEnd: Date;
  totalQuantity: number;
}

export interface UsageAggregationDocument extends UsageAggregationAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const UsageAggregationSchema = new Schema<UsageAggregationDocument>(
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
    periodStart: { type: Date, required: true },
    periodEnd: { type: Date, required: true },
    totalQuantity: { type: Number, required: true, default: 0, min: 0 },
  },
  {
    timestamps: true,
    collection: "usageAggregations",
  },
);

UsageAggregationSchema.index({ workspaceId: 1, metric: 1, periodStart: 1 }, { unique: true });

export const UsageAggregationModel: Model<UsageAggregationDocument> =
  mongoose.models.UsageAggregation ||
  mongoose.model<UsageAggregationDocument>("UsageAggregation", UsageAggregationSchema);
