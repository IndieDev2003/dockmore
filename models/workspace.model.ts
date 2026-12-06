import mongoose, { type Document, type Model, Schema } from "mongoose";

export type WorkspaceType = "personal" | "team" | "organization";
export type WorkspaceStatus = "active" | "suspended" | "deleted";

export interface WorkspaceAttrs {
  name: string;
  slug: string;
  type: WorkspaceType;
  ownerId: string;
  status: WorkspaceStatus;
}

export interface WorkspaceDocument extends WorkspaceAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const WorkspaceSchema = new Schema<WorkspaceDocument>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    type: {
      type: String,
      required: true,
      enum: ["personal", "team", "organization"],
      default: "personal",
    },
    ownerId: { type: String, required: true, index: true },
    status: {
      type: String,
      required: true,
      enum: ["active", "suspended", "deleted"],
      default: "active",
      index: true,
    },
  },
  {
    timestamps: true,
    collection: "workspaces",
  },
);

WorkspaceSchema.index({ ownerId: 1, status: 1 });

export const WorkspaceModel: Model<WorkspaceDocument> =
  mongoose.models.Workspace || mongoose.model<WorkspaceDocument>("Workspace", WorkspaceSchema);
