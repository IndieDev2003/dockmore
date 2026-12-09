import mongoose, { type Document, type Model, Schema } from "mongoose";

export interface SupportAttachmentMeta {
  name: string;
  mimeType: string;
  size: number;
}

export interface SupportMessageAttrs {
  ticketId: mongoose.Types.ObjectId;
  workspaceId: mongoose.Types.ObjectId;
  senderId: string;
  senderType: "customer" | "support" | "system";
  senderName: string;
  body: string;
  isInternalNote: boolean;
  attachments: SupportAttachmentMeta[];
}

export interface SupportMessageDocument extends SupportMessageAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const AttachmentSchema = new Schema<SupportAttachmentMeta>(
  {
    name: { type: String, required: true, maxlength: 180 },
    mimeType: { type: String, required: true, maxlength: 120 },
    size: { type: Number, required: true, min: 0, max: 10 * 1024 * 1024 },
  },
  { _id: false },
);

const SupportMessageSchema = new Schema<SupportMessageDocument>(
  {
    ticketId: { type: Schema.Types.ObjectId, ref: "SupportTicket", required: true, index: true },
    workspaceId: { type: Schema.Types.ObjectId, ref: "Workspace", required: true, index: true },
    senderId: { type: String, required: true },
    senderType: {
      type: String,
      required: true,
      enum: ["customer", "support", "system"],
    },
    senderName: { type: String, required: true, trim: true, maxlength: 120 },
    body: { type: String, required: true, trim: true, maxlength: 10000 },
    isInternalNote: { type: Boolean, default: false, index: true },
    attachments: { type: [AttachmentSchema], default: [] },
  },
  {
    timestamps: true,
    collection: "supportMessages",
  },
);

SupportMessageSchema.index({ ticketId: 1, createdAt: 1 });

export const SupportMessageModel: Model<SupportMessageDocument> =
  mongoose.models.SupportMessage ||
  mongoose.model<SupportMessageDocument>("SupportMessage", SupportMessageSchema);
