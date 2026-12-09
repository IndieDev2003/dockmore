import mongoose, { type Document, type Model, Schema } from "mongoose";

export type SupportTicketCategory =
  | "account_login"
  | "billing_payments"
  | "storage_connections"
  | "upload_download"
  | "file_transfers"
  | "synchronization"
  | "bug_report"
  | "feature_request"
  | "other";

export type SupportTicketStatus =
  | "open"
  | "in_progress"
  | "waiting_for_customer"
  | "waiting_for_support"
  | "resolved"
  | "closed";

export type SupportTicketPriority = "low" | "normal" | "high" | "urgent";

export interface SupportTicketAttrs {
  ticketNumber: string;
  ownerId: string;
  workspaceId: mongoose.Types.ObjectId;
  category: SupportTicketCategory;
  subject: string;
  status: SupportTicketStatus;
  priority: SupportTicketPriority;
  assignedAdminId: string | null;
  lastMessageAt: Date;
  resolvedAt: Date | null;
}

export interface SupportTicketDocument extends SupportTicketAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const SupportTicketSchema = new Schema<SupportTicketDocument>(
  {
    ticketNumber: { type: String, required: true, unique: true, trim: true },
    ownerId: { type: String, required: true, index: true },
    workspaceId: { type: Schema.Types.ObjectId, ref: "Workspace", required: true, index: true },
    category: {
      type: String,
      required: true,
      enum: [
        "account_login",
        "billing_payments",
        "storage_connections",
        "upload_download",
        "file_transfers",
        "synchronization",
        "bug_report",
        "feature_request",
        "other",
      ],
      index: true,
    },
    subject: { type: String, required: true, trim: true, maxlength: 200 },
    status: {
      type: String,
      required: true,
      enum: [
        "open",
        "in_progress",
        "waiting_for_customer",
        "waiting_for_support",
        "resolved",
        "closed",
      ],
      default: "open",
      index: true,
    },
    priority: {
      type: String,
      required: true,
      enum: ["low", "normal", "high", "urgent"],
      default: "normal",
    },
    assignedAdminId: { type: String, default: null, index: true },
    lastMessageAt: { type: Date, default: () => new Date() },
    resolvedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: "supportTickets",
  },
);

SupportTicketSchema.index({ workspaceId: 1, createdAt: -1 });
SupportTicketSchema.index({ status: 1, priority: 1, lastMessageAt: -1 });

export const SupportTicketModel: Model<SupportTicketDocument> =
  mongoose.models.SupportTicket ||
  mongoose.model<SupportTicketDocument>("SupportTicket", SupportTicketSchema);
