import mongoose, { type Document, type Model, Schema } from "mongoose";
import type { ProviderType } from "@/lib/validation/schemas";

export interface WebhookSubscriptionAttrs {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  connectionId: mongoose.Types.ObjectId;
  provider: ProviderType;
  channelId: string;
  resourceId: string;
  expiresAt?: Date;
  status: "active" | "expired" | "revoked";
}

export interface WebhookSubscriptionDocument extends WebhookSubscriptionAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const WebhookSubscriptionSchema = new Schema<WebhookSubscriptionDocument>(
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
    provider: {
      type: String,
      required: true,
      enum: ["s3", "google_drive", "dropbox", "onedrive"],
    },
    channelId: { type: String, required: true, unique: true },
    resourceId: { type: String, required: true },
    expiresAt: { type: Date },
    status: {
      type: String,
      required: true,
      enum: ["active", "expired", "revoked"],
      default: "active",
      index: true,
    },
  },
  {
    timestamps: true,
    collection: "webhookSubscriptions",
  },
);

WebhookSubscriptionSchema.index({ workspaceId: 1, status: 1 });

export const WebhookSubscriptionModel: Model<WebhookSubscriptionDocument> =
  mongoose.models.WebhookSubscription ||
  mongoose.model<WebhookSubscriptionDocument>(
    "WebhookSubscription",
    WebhookSubscriptionSchema,
  );
