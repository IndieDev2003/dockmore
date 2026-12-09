import mongoose, { type Document, type Model, Schema } from "mongoose";

export interface MediaAssetAttrs {
  url: string;
  alt: string;
  caption: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: string;
}

export interface MediaAssetDocument extends MediaAssetAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const MediaAssetSchema = new Schema<MediaAssetDocument>(
  {
    url: { type: String, required: true, trim: true },
    alt: { type: String, default: "", maxlength: 250 },
    caption: { type: String, default: "", maxlength: 400 },
    mimeType: { type: String, default: "image/png" },
    sizeBytes: { type: Number, default: 0, min: 0 },
    uploadedBy: { type: String, required: true, index: true },
  },
  {
    timestamps: true,
    collection: "mediaAssets",
  },
);

export const MediaAssetModel: Model<MediaAssetDocument> =
  mongoose.models.MediaAsset || mongoose.model<MediaAssetDocument>("MediaAsset", MediaAssetSchema);
