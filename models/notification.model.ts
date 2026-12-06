import mongoose, { type Document, type Model, Schema } from "mongoose";

export type NotificationSeverity = "info" | "success" | "warning" | "error";

export interface NotificationAttrs {
  ownerId: string;
  workspaceId: mongoose.Types.ObjectId;
  type: string;
  title: string;
  message: string;
  severity: NotificationSeverity;
  read: boolean;
  actionUrl?: string;
}

export interface NotificationDocument extends NotificationAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
}

const NotificationSchema = new Schema<NotificationDocument>(
  {
    ownerId: { type: String, required: true, index: true },
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
      index: true,
    },
    type: { type: String, required: true },
    title: { type: String, required: true, maxlength: 200 },
    message: { type: String, required: true, maxlength: 1000 },
    severity: {
      type: String,
      required: true,
      enum: ["info", "success", "warning", "error"],
      default: "info",
    },
    read: { type: Boolean, required: true, default: false, index: true },
    actionUrl: { type: String },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: "notifications",
  },
);

NotificationSchema.index({ workspaceId: 1, read: 1, createdAt: -1 });

export const NotificationModel: Model<NotificationDocument> =
  mongoose.models.Notification ||
  mongoose.model<NotificationDocument>("Notification", NotificationSchema);
