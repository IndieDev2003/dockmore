import mongoose, { type Document, type Model, Schema } from "mongoose";

export interface ActivityLogAttrs {
  userId: string;
  workspaceId?: mongoose.Types.ObjectId;
  connectionId?: mongoose.Types.ObjectId;
  action: string;
  resourceType:
    | "connection"
    | "file"
    | "folder"
    | "transfer"
    | "sync"
    | "account"
    | "billing"
    | "workspace"
    | "admin"
    | "blog"
    | "ai"
    | "support"
    | "seo"
    | "help";
  resourceId?: string;
  resourceName?: string;
  status: "success" | "failure";
  details?: Record<string, unknown>;
}

export interface ActivityLogDocument extends ActivityLogAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
}

const ActivityLogSchema = new Schema<ActivityLogDocument>(
  {
    userId: { type: String, required: true, index: true },
    workspaceId: { type: Schema.Types.ObjectId, ref: "Workspace", index: true },
    connectionId: { type: Schema.Types.ObjectId, ref: "StorageConnection", index: true },
    action: { type: String, required: true },
    resourceType: {
      type: String,
      required: true,
      enum: [
        "connection",
        "file",
        "folder",
        "transfer",
        "sync",
        "account",
        "billing",
        "workspace",
        "admin",
        "blog",
        "ai",
        "support",
        "seo",
        "help",
      ],
    },
    resourceId: { type: String },
    resourceName: { type: String },
    status: { type: String, required: true, enum: ["success", "failure"] },
    details: { type: Schema.Types.Mixed },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: "activityLogs",
  },
);

ActivityLogSchema.index({ workspaceId: 1, createdAt: -1 });
ActivityLogSchema.index({ userId: 1, createdAt: -1 });

export const ActivityLogModel: Model<ActivityLogDocument> =
  mongoose.models.ActivityLog ||
  mongoose.model<ActivityLogDocument>("ActivityLog", ActivityLogSchema);
