import mongoose, { type Document, type Model, Schema } from "mongoose";

export interface HelpArticleRevision {
  version: number;
  title: string;
  contentHtml: string;
  editedBy: string;
  editedAt: Date;
}

export interface HelpArticleAttrs {
  title: string;
  slug: string;
  excerpt: string;
  category: string;
  tags: string[];
  contentJson: Record<string, unknown>;
  contentHtml: string;
  status: "draft" | "published" | "archived";
  seo: {
    title: string;
    description: string;
    noIndex: boolean;
  };
  helpfulCount: number;
  notHelpfulCount: number;
  revisions: HelpArticleRevision[];
  authorId: string;
  publishedAt: Date | null;
}

export interface HelpArticleDocument extends HelpArticleAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const HelpRevisionSchema = new Schema<HelpArticleRevision>(
  {
    version: { type: Number, required: true },
    title: { type: String, required: true },
    contentHtml: { type: String, required: true },
    editedBy: { type: String, required: true },
    editedAt: { type: Date, required: true },
  },
  { _id: false },
);

const HelpArticleSchema = new Schema<HelpArticleDocument>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    excerpt: { type: String, default: "", trim: true, maxlength: 500 },
    category: { type: String, required: true, trim: true, default: "General", maxlength: 80 },
    tags: { type: [String], default: [] },
    contentJson: { type: Schema.Types.Mixed, default: { type: "doc", content: [] } },
    contentHtml: { type: String, default: "" },
    status: {
      type: String,
      required: true,
      enum: ["draft", "published", "archived"],
      default: "draft",
      index: true,
    },
    seo: {
      title: { type: String, default: "", maxlength: 160 },
      description: { type: String, default: "", maxlength: 320 },
      noIndex: { type: Boolean, default: false },
    },
    helpfulCount: { type: Number, default: 0, min: 0 },
    notHelpfulCount: { type: Number, default: 0, min: 0 },
    revisions: { type: [HelpRevisionSchema], default: [] },
    authorId: { type: String, required: true },
    publishedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: "helpArticles",
  },
);

HelpArticleSchema.index({ status: 1, category: 1 });

export const HelpArticleModel: Model<HelpArticleDocument> =
  mongoose.models.HelpArticle ||
  mongoose.model<HelpArticleDocument>("HelpArticle", HelpArticleSchema);
