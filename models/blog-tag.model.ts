import mongoose, { type Document, type Model, Schema } from "mongoose";

export interface BlogTagAttrs {
  name: string;
  slug: string;
}

export interface BlogTagDocument extends BlogTagAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const BlogTagSchema = new Schema<BlogTagDocument>(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
  },
  {
    timestamps: true,
    collection: "blogTags",
  },
);

export const BlogTagModel: Model<BlogTagDocument> =
  mongoose.models.BlogTag || mongoose.model<BlogTagDocument>("BlogTag", BlogTagSchema);
