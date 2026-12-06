import mongoose, { type Document, type Model, Schema } from "mongoose";

export interface UserPreferenceAttrs {
  userId: string;
  defaultExplorerView: "grid" | "list";
  theme: "light" | "dark" | "system";
  itemsPerPage: number;
  autoSyncEnabled: boolean;
}

export interface UserPreferenceDocument extends UserPreferenceAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const UserPreferenceSchema = new Schema<UserPreferenceDocument>(
  {
    userId: { type: String, required: true, unique: true, index: true },
    defaultExplorerView: { type: String, enum: ["grid", "list"], default: "list" },
    theme: { type: String, enum: ["light", "dark", "system"], default: "system" },
    itemsPerPage: { type: Number, default: 50, min: 10, max: 100 },
    autoSyncEnabled: { type: Boolean, default: false },
  },
  {
    timestamps: true,
    collection: "userPreferences",
  },
);

export const UserPreferenceModel: Model<UserPreferenceDocument> =
  mongoose.models.UserPreference ||
  mongoose.model<UserPreferenceDocument>("UserPreference", UserPreferenceSchema);
