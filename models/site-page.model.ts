import mongoose, { type Document, type Model, Schema } from "mongoose";

export interface SitePageAttrs {
  path: string;
  title: string;
  description: string;
  ogImage: string | null;
  noIndex: boolean;
  updatedBy: string;
}

export interface SitePageDocument extends SitePageAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const SitePageSchema = new Schema<SitePageDocument>(
  {
    path: { type: String, required: true, unique: true, trim: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, required: true, trim: true, maxlength: 320 },
    ogImage: { type: String, default: null },
    noIndex: { type: Boolean, default: false },
    updatedBy: { type: String, default: "system" },
  },
  {
    timestamps: true,
    collection: "sitePages",
  },
);

export const SitePageModel: Model<SitePageDocument> =
  mongoose.models.SitePage || mongoose.model<SitePageDocument>("SitePage", SitePageSchema);
