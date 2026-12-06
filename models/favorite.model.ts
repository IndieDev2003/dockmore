import mongoose, { type Document, type Model, Schema } from "mongoose";

export interface FavoriteAttrs {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  connectionId: mongoose.Types.ObjectId;
  providerFileId: string;
  name: string;
  isFolder: boolean;
  mimeType?: string;
  size?: number;
  parentId?: string;
}

export interface FavoriteDocument extends FavoriteAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const FavoriteSchema = new Schema<FavoriteDocument>(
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
    providerFileId: { type: String, required: true },
    name: { type: String, required: true },
    isFolder: { type: Boolean, required: true, default: false },
    mimeType: { type: String },
    size: { type: Number },
    parentId: { type: String },
  },
  {
    timestamps: true,
    collection: "favorites",
  },
);

FavoriteSchema.index(
  { workspaceId: 1, connectionId: 1, providerFileId: 1 },
  { unique: true },
);

export const FavoriteModel: Model<FavoriteDocument> =
  mongoose.models.Favorite || mongoose.model<FavoriteDocument>("Favorite", FavoriteSchema);
