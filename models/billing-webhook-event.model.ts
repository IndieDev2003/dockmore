import mongoose, { type Document, type Model, Schema } from "mongoose";

export interface BillingWebhookEventAttrs {
  provider: string;
  eventId: string;
  eventType: string;
  status: "processed" | "ignored" | "failed";
  payloadHash: string;
  error?: string;
  processedAt: Date;
}

export interface BillingWebhookEventDocument extends BillingWebhookEventAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const BillingWebhookEventSchema = new Schema<BillingWebhookEventDocument>(
  {
    provider: { type: String, required: true },
    eventId: { type: String, required: true },
    eventType: { type: String, required: true },
    status: {
      type: String,
      required: true,
      enum: ["processed", "ignored", "failed"],
      default: "processed",
    },
    payloadHash: { type: String, required: true },
    error: { type: String },
    processedAt: { type: Date, required: true, default: () => new Date() },
  },
  {
    timestamps: true,
    collection: "billingWebhookEvents",
  },
);

BillingWebhookEventSchema.index({ provider: 1, eventId: 1 }, { unique: true });

export const BillingWebhookEventModel: Model<BillingWebhookEventDocument> =
  mongoose.models.BillingWebhookEvent ||
  mongoose.model<BillingWebhookEventDocument>(
    "BillingWebhookEvent",
    BillingWebhookEventSchema,
  );
