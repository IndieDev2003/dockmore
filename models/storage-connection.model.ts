import mongoose, { type Document, type Model, Schema } from "mongoose";
import type { ProviderType } from "@/lib/validation/schemas";

export type ConnectionStatus =
  | "active"
  | "expired"
  | "error"
  | "disconnected"
  | "reauthorization_required";
export type ConnectionAuthType = "credentials" | "oauth";

export interface ProviderCapabilitiesDoc {
  supportsFolders: boolean;
  supportsMultipartUpload: boolean;
  supportsResumableUpload: boolean;
  supportsNativeCopy: boolean;
  supportsMove: boolean;
  supportsSearch: boolean;
  supportsWebhooks: boolean;
  supportsSharing: boolean;
  supportsQuota: boolean;
}

export interface StorageConnectionAttrs {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  provider: ProviderType;
  name: string;
  status: ConnectionStatus;
  authType: ConnectionAuthType;
  credentialsEncrypted: string;
  credentialKeyVersion?: string;
  providerConfig: Record<string, unknown>;
  capabilities: ProviderCapabilitiesDoc;
  lastVerifiedAt?: Date;
  lastSyncedAt?: Date;
  lastError?: string;
}

export interface StorageConnectionDocument extends StorageConnectionAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const StorageConnectionSchema = new Schema<StorageConnectionDocument>(
  {
    userId: { type: String, required: true, index: true },
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
      index: true,
    },
    provider: {
      type: String,
      required: true,
      enum: ["s3", "google_drive", "dropbox", "onedrive"],
    },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    status: {
      type: String,
      required: true,
      enum: ["active", "expired", "error", "disconnected", "reauthorization_required"],
      default: "active",
      index: true,
    },
    authType: {
      type: String,
      required: true,
      enum: ["credentials", "oauth"],
    },
    credentialsEncrypted: { type: String, required: true, select: false },
    credentialKeyVersion: { type: String, default: "v1" },
    providerConfig: { type: Schema.Types.Mixed, default: {} },
    capabilities: {
      supportsFolders: { type: Boolean, default: true },
      supportsMultipartUpload: { type: Boolean, default: false },
      supportsResumableUpload: { type: Boolean, default: false },
      supportsNativeCopy: { type: Boolean, default: false },
      supportsMove: { type: Boolean, default: false },
      supportsSearch: { type: Boolean, default: false },
      supportsWebhooks: { type: Boolean, default: false },
      supportsSharing: { type: Boolean, default: false },
      supportsQuota: { type: Boolean, default: false },
    },
    lastVerifiedAt: { type: Date },
    lastSyncedAt: { type: Date },
    lastError: { type: String },
  },
  {
    timestamps: true,
    collection: "storageConnections",
  },
);

StorageConnectionSchema.index({ workspaceId: 1, status: 1 });
StorageConnectionSchema.index({ workspaceId: 1, provider: 1 });
StorageConnectionSchema.index({ userId: 1, status: 1 });

export const StorageConnectionModel: Model<StorageConnectionDocument> =
  mongoose.models.StorageConnection ||
  mongoose.model<StorageConnectionDocument>("StorageConnection", StorageConnectionSchema);
