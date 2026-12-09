import mongoose, { type Document, type Model, Schema } from "mongoose";

export type UserRole =
  | "user"
  | "super_admin"
  | "admin"
  | "content_admin"
  | "support_admin"
  | "billing_admin";
export type AccountStatus = "active" | "suspended" | "deletion_requested" | "deleted";

export interface UserProfileAttrs {
  userId: string;
  role: UserRole;
  accountStatus: AccountStatus;
  defaultWorkspaceId?: mongoose.Types.ObjectId;
  locale: string;
  timezone: string;
  onboardingCompleted: boolean;
}

export interface UserProfileDocument extends UserProfileAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const UserProfileSchema = new Schema<UserProfileDocument>(
  {
    userId: { type: String, required: true, unique: true, index: true },
    role: {
      type: String,
      required: true,
      enum: ["user", "super_admin", "admin", "content_admin", "support_admin", "billing_admin"],
      default: "user",
    },
    accountStatus: {
      type: String,
      required: true,
      enum: ["active", "suspended", "deletion_requested", "deleted"],
      default: "active",
      index: true,
    },
    defaultWorkspaceId: { type: Schema.Types.ObjectId, ref: "Workspace" },
    locale: { type: String, default: "en" },
    timezone: { type: String, default: "UTC" },
    onboardingCompleted: { type: Boolean, default: false },
  },
  {
    timestamps: true,
    collection: "userProfiles",
  },
);

export const UserProfileModel: Model<UserProfileDocument> =
  mongoose.models.UserProfile ||
  mongoose.model<UserProfileDocument>("UserProfile", UserProfileSchema);
