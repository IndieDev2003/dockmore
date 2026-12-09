import mongoose, { type Document, type Model, Schema } from "mongoose";

export type BlogPostStatus = "draft" | "in_review" | "scheduled" | "published" | "archived";

export interface BlogSeoAttrs {
  title: string;
  description: string;
  canonicalUrl: string | null;
  focusKeyword: string | null;
  keywords: string[];
  ogTitle: string | null;
  ogDescription: string | null;
  ogImage: string | null;
  noIndex: boolean;
}

export interface BlogPostAttrs {
  title: string;
  slug: string;
  excerpt: string;
  contentJson: Record<string, unknown>;
  contentHtml: string;
  featuredImage: string | null;
  authorId: string;
  authorName: string;
  categoryIds: mongoose.Types.ObjectId[];
  tags: string[];
  status: BlogPostStatus;
  seo: BlogSeoAttrs;
  aiAssisted: boolean;
  publishedAt: Date | null;
  scheduledAt: Date | null;
  publishedBy: string | null;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  readingTimeMinutes: number;
  viewCount: number;
}

export interface BlogPostDocument extends BlogPostAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const BlogSeoSchema = new Schema<BlogSeoAttrs>(
  {
    title: { type: String, default: "", maxlength: 160 },
    description: { type: String, default: "", maxlength: 320 },
    canonicalUrl: { type: String, default: null },
    focusKeyword: { type: String, default: null },
    keywords: { type: [String], default: [] },
    ogTitle: { type: String, default: null },
    ogDescription: { type: String, default: null },
    ogImage: { type: String, default: null },
    noIndex: { type: Boolean, default: false },
  },
  { _id: false },
);

const BlogPostSchema = new Schema<BlogPostDocument>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    excerpt: { type: String, default: "", trim: true, maxlength: 500 },
    contentJson: { type: Schema.Types.Mixed, default: { type: "doc", content: [] } },
    contentHtml: { type: String, default: "" },
    featuredImage: { type: String, default: null },
    authorId: { type: String, required: true, index: true },
    authorName: { type: String, required: true, trim: true, default: "DockMore Editorial" },
    categoryIds: { type: [Schema.Types.ObjectId], ref: "BlogCategory", default: [] },
    tags: { type: [String], default: [] },
    status: {
      type: String,
      required: true,
      enum: ["draft", "in_review", "scheduled", "published", "archived"],
      default: "draft",
      index: true,
    },
    seo: { type: BlogSeoSchema, default: () => ({}) },
    aiAssisted: { type: Boolean, default: false },
    publishedAt: { type: Date, default: null },
    scheduledAt: { type: Date, default: null },
    publishedBy: { type: String, default: null },
    reviewedBy: { type: String, default: null },
    reviewedAt: { type: Date, default: null },
    readingTimeMinutes: { type: Number, default: 1, min: 1 },
    viewCount: { type: Number, default: 0, min: 0 },
  },
  {
    timestamps: true,
    collection: "blogPosts",
  },
);

BlogPostSchema.index({ status: 1, publishedAt: -1 });
BlogPostSchema.index({ status: 1, scheduledAt: 1 });
BlogPostSchema.index({ categoryIds: 1, status: 1 });
BlogPostSchema.index({ tags: 1, status: 1 });

export const BlogPostModel: Model<BlogPostDocument> =
  mongoose.models.BlogPost || mongoose.model<BlogPostDocument>("BlogPost", BlogPostSchema);
