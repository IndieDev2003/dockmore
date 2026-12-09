import mongoose, { type Document, type Model, Schema } from "mongoose";

export interface BlogCategoryAttrs {
  name: string;
  slug: string;
  description: string;
}

export interface BlogCategoryDocument extends BlogCategoryAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const BlogCategorySchema = new Schema<BlogCategoryDocument>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    description: { type: String, default: "", maxlength: 300 },
  },
  {
    timestamps: true,
    collection: "blogCategories",
  },
);

export const BlogCategoryModel: Model<BlogCategoryDocument> =
  mongoose.models.BlogCategory ||
  mongoose.model<BlogCategoryDocument>("BlogCategory", BlogCategorySchema);
