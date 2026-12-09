import mongoose, { type Document, type Model, Schema } from "mongoose";

export interface BlogRevisionAttrs {
  postId: mongoose.Types.ObjectId;
  version: number;
  title: string;
  excerpt: string;
  contentJson: Record<string, unknown>;
  contentHtml: string;
  editedBy: string;
  changeSummary: string;
}

export interface BlogRevisionDocument extends BlogRevisionAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
}

const BlogRevisionSchema = new Schema<BlogRevisionDocument>(
  {
    postId: { type: Schema.Types.ObjectId, ref: "BlogPost", required: true, index: true },
    version: { type: Number, required: true, min: 1 },
    title: { type: String, required: true, trim: true },
    excerpt: { type: String, default: "" },
    contentJson: { type: Schema.Types.Mixed, required: true },
    contentHtml: { type: String, default: "" },
    editedBy: { type: String, required: true },
    changeSummary: { type: String, default: "Saved revision", maxlength: 200 },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: "blogRevisions",
  },
);

BlogRevisionSchema.index({ postId: 1, version: -1 }, { unique: true });

export const BlogRevisionModel: Model<BlogRevisionDocument> =
  mongoose.models.BlogRevision ||
  mongoose.model<BlogRevisionDocument>("BlogRevision", BlogRevisionSchema);
