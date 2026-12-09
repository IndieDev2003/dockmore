import mongoose from "mongoose";
import { connectDB } from "@/lib/db/mongoose";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import {
  estimateReadingTimeMinutes,
  injectHeadingIds,
  sanitizeRichHtml,
} from "@/lib/security/sanitize";
import { BlogCategoryModel } from "@/models/blog-category.model";
import {
  type BlogPostDocument,
  BlogPostModel,
  type BlogPostStatus,
  type BlogSeoAttrs,
} from "@/models/blog-post.model";
import { BlogRevisionModel } from "@/models/blog-revision.model";
import { BlogTagModel } from "@/models/blog-tag.model";
import { recordActivity } from "@/modules/activity/activity.service";

export function normalizeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 140);
}

function serializeBlogPost(
  doc: BlogPostDocument | (Omit<BlogPostDocument, never> & { _id: mongoose.Types.ObjectId }),
  categoryMap?: Map<string, { id: string; name: string; slug: string }>,
) {
  const catIds = (doc.categoryIds ?? []).map((id) => id.toString());
  const categories = categoryMap
    ? catIds.map((id) => categoryMap.get(id)).filter((c): c is NonNullable<typeof c> => Boolean(c))
    : [];

  return {
    id: doc._id.toString(),
    title: doc.title,
    slug: doc.slug,
    excerpt: doc.excerpt,
    contentJson: doc.contentJson,
    contentHtml: doc.contentHtml,
    featuredImage: doc.featuredImage,
    authorId: doc.authorId,
    authorName: doc.authorName,
    categoryIds: catIds,
    categories,
    tags: doc.tags ?? [],
    status: doc.status,
    seo: doc.seo,
    aiAssisted: doc.aiAssisted,
    publishedAt: doc.publishedAt ? doc.publishedAt.toISOString() : null,
    scheduledAt: doc.scheduledAt ? doc.scheduledAt.toISOString() : null,
    publishedBy: doc.publishedBy ?? null,
    reviewedBy: doc.reviewedBy ?? null,
    reviewedAt: doc.reviewedAt ? doc.reviewedAt.toISOString() : null,
    readingTimeMinutes: doc.readingTimeMinutes ?? 1,
    viewCount: doc.viewCount ?? 0,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

async function getCategoryMap() {
  const cats = await BlogCategoryModel.find().lean();
  return new Map(
    cats.map((c) => [c._id.toString(), { id: c._id.toString(), name: c.name, slug: c.slug }]),
  );
}

async function ensureTagsExist(tags: string[]): Promise<string[]> {
  const normalizedTags = Array.from(new Set(tags.map((t) => t.trim()).filter((t) => t.length > 0)));
  for (const tagName of normalizedTags) {
    const slug = normalizeSlug(tagName);
    if (!slug) continue;
    await BlogTagModel.updateOne(
      { slug },
      { $setOnInsert: { name: tagName.slice(0, 60), slug } },
      { upsert: true },
    ).catch(() => undefined);
  }
  return normalizedTags;
}

export async function listAdminBlogPosts(filters?: { status?: BlogPostStatus; search?: string }) {
  await connectDB();
  const query: Record<string, unknown> = {};
  if (filters?.status) {
    query.status = filters.status;
  }
  if (filters?.search?.trim()) {
    const regex = new RegExp(filters.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    query.$or = [{ title: regex }, { slug: regex }, { tags: regex }];
  }

  const [posts, categoryMap] = await Promise.all([
    BlogPostModel.find(query).sort({ updatedAt: -1 }).limit(100).lean(),
    getCategoryMap(),
  ]);

  return posts.map((post) => serializeBlogPost(post as BlogPostDocument, categoryMap));
}

export async function getAdminBlogPostById(id: string) {
  await connectDB();
  if (!mongoose.isValidObjectId(id)) {
    throw new ValidationError("Invalid blog post ID");
  }
  const [post, categoryMap] = await Promise.all([
    BlogPostModel.findById(id).lean(),
    getCategoryMap(),
  ]);
  if (!post) {
    throw new NotFoundError("Blog post not found");
  }
  return serializeBlogPost(post as BlogPostDocument, categoryMap);
}

export async function createBlogPost(params: {
  adminUserId: string;
  authorName: string;
  title: string;
  slug?: string;
  excerpt?: string;
  contentJson?: Record<string, unknown>;
  contentHtml?: string;
  featuredImage?: string | null;
  categoryIds?: string[];
  tags?: string[];
  seo?: Partial<BlogSeoAttrs>;
  aiAssisted?: boolean;
}) {
  await connectDB();
  const slug = normalizeSlug(params.slug?.trim() || params.title);
  if (!slug) {
    throw new ValidationError("A valid title or URL slug is required");
  }

  const duplicate = await BlogPostModel.findOne({ slug }).select("_id").lean();
  if (duplicate) {
    throw new ConflictError(`A blog post with slug '${slug}' already exists`);
  }

  const sanitizedHtml = injectHeadingIds(sanitizeRichHtml(params.contentHtml ?? ""));
  const readingTimeMinutes = estimateReadingTimeMinutes(sanitizedHtml || params.title);
  const categoryObjIds = (params.categoryIds ?? [])
    .filter((id) => mongoose.isValidObjectId(id))
    .map((id) => new mongoose.Types.ObjectId(id));
  const cleanTags = await ensureTagsExist(params.tags ?? []);

  const post = await BlogPostModel.create({
    title: params.title.trim(),
    slug,
    excerpt: (params.excerpt ?? "").trim(),
    contentJson: params.contentJson ?? { type: "doc", content: [] },
    contentHtml: sanitizedHtml,
    featuredImage: params.featuredImage ?? null,
    authorId: params.adminUserId,
    authorName: params.authorName.trim() || "DockMore Editorial",
    categoryIds: categoryObjIds,
    tags: cleanTags,
    status: "draft", // Always start as draft; AI/creation cannot auto-publish
    seo: {
      title: params.seo?.title ?? "",
      description: params.seo?.description ?? "",
      canonicalUrl: params.seo?.canonicalUrl ?? null,
      focusKeyword: params.seo?.focusKeyword ?? null,
      keywords: params.seo?.keywords ?? [],
      ogTitle: params.seo?.ogTitle ?? null,
      ogDescription: params.seo?.ogDescription ?? null,
      ogImage: params.seo?.ogImage ?? null,
      noIndex: params.seo?.noIndex ?? false,
    },
    aiAssisted: Boolean(params.aiAssisted),
    publishedAt: null,
    scheduledAt: null,
    publishedBy: null,
    reviewedBy: null,
    reviewedAt: null,
    readingTimeMinutes,
  });

  await BlogRevisionModel.create({
    postId: post._id,
    version: 1,
    title: post.title,
    excerpt: post.excerpt,
    contentJson: post.contentJson,
    contentHtml: post.contentHtml,
    editedBy: params.adminUserId,
    changeSummary: "Initial draft created",
  });

  await recordActivity({
    userId: params.adminUserId,
    action: "admin.blog.created",
    resourceType: "blog",
    resourceId: post._id.toString(),
    resourceName: post.title,
    status: "success",
  });

  const categoryMap = await getCategoryMap();
  return serializeBlogPost(post, categoryMap);
}

export async function updateBlogPost(params: {
  adminUserId: string;
  postId: string;
  title?: string;
  slug?: string;
  excerpt?: string;
  contentJson?: Record<string, unknown>;
  contentHtml?: string;
  featuredImage?: string | null;
  categoryIds?: string[];
  tags?: string[];
  seo?: Partial<BlogSeoAttrs>;
  aiAssisted?: boolean;
  changeSummary?: string;
  moveToReview?: boolean;
}) {
  await connectDB();
  if (!mongoose.isValidObjectId(params.postId)) {
    throw new ValidationError("Invalid blog post ID");
  }

  const post = await BlogPostModel.findById(params.postId);
  if (!post) {
    throw new NotFoundError("Blog post not found");
  }

  if (params.slug !== undefined) {
    const nextSlug = normalizeSlug(params.slug);
    if (!nextSlug) {
      throw new ValidationError("Slug cannot be empty");
    }
    if (nextSlug !== post.slug) {
      const conflict = await BlogPostModel.findOne({
        slug: nextSlug,
        _id: { $ne: post._id },
      })
        .select("_id")
        .lean();
      if (conflict) {
        throw new ConflictError(`Slug '${nextSlug}' is already in use`);
      }
      post.slug = nextSlug;
    }
  }

  if (params.title !== undefined) post.title = params.title.trim();
  if (params.excerpt !== undefined) post.excerpt = params.excerpt.trim();
  if (params.contentJson !== undefined) post.contentJson = params.contentJson;
  if (params.contentHtml !== undefined) {
    post.contentHtml = injectHeadingIds(sanitizeRichHtml(params.contentHtml));
    post.readingTimeMinutes = estimateReadingTimeMinutes(post.contentHtml || post.title);
  }
  if (params.featuredImage !== undefined) post.featuredImage = params.featuredImage;
  if (params.categoryIds !== undefined) {
    post.categoryIds = params.categoryIds
      .filter((id) => mongoose.isValidObjectId(id))
      .map((id) => new mongoose.Types.ObjectId(id));
  }
  if (params.tags !== undefined) {
    post.tags = await ensureTagsExist(params.tags);
  }
  if (params.seo !== undefined) {
    post.seo = {
      ...post.seo,
      ...params.seo,
    };
  }
  if (params.aiAssisted !== undefined) {
    post.aiAssisted = params.aiAssisted;
  }
  if (params.moveToReview && post.status === "draft") {
    post.status = "in_review";
  }

  await post.save();

  const latestRev = await BlogRevisionModel.findOne({ postId: post._id })
    .sort({ version: -1 })
    .select("version")
    .lean();
  const nextVersion = (latestRev?.version ?? 0) + 1;

  await BlogRevisionModel.create({
    postId: post._id,
    version: nextVersion,
    title: post.title,
    excerpt: post.excerpt,
    contentJson: post.contentJson,
    contentHtml: post.contentHtml,
    editedBy: params.adminUserId,
    changeSummary: params.changeSummary?.trim() || "Updated content",
  });

  await recordActivity({
    userId: params.adminUserId,
    action: "admin.blog.updated",
    resourceType: "blog",
    resourceId: post._id.toString(),
    resourceName: post.title,
    status: "success",
    details: { revision: nextVersion },
  });

  const categoryMap = await getCategoryMap();
  return serializeBlogPost(post, categoryMap);
}

/**
 * Explicit human-authorized publication / scheduling / unpublishing workflow.
 * Never invoked autonomously by AI generation endpoints.
 */
export async function transitionBlogPostStatus(params: {
  adminUserId: string;
  postId: string;
  action: "submit_review" | "publish" | "schedule" | "unpublish" | "archive";
  scheduledAt?: string | null;
  humanConfirmed: boolean;
}) {
  await connectDB();
  if (!mongoose.isValidObjectId(params.postId)) {
    throw new ValidationError("Invalid blog post ID");
  }

  const post = await BlogPostModel.findById(params.postId);
  if (!post) {
    throw new NotFoundError("Blog post not found");
  }

  if ((params.action === "publish" || params.action === "schedule") && !params.humanConfirmed) {
    throw new ValidationError(
      "Explicit human review confirmation is required before publishing or scheduling a post",
    );
  }

  const now = new Date();

  switch (params.action) {
    case "submit_review":
      post.status = "in_review";
      break;
    case "publish":
      if (!post.title.trim() || !post.contentHtml.trim()) {
        throw new ValidationError("Cannot publish a post without a title and body content");
      }
      post.status = "published";
      post.publishedAt = post.publishedAt ?? now;
      post.scheduledAt = null;
      post.reviewedBy = params.adminUserId;
      post.reviewedAt = now;
      post.publishedBy = params.adminUserId;
      break;
    case "schedule": {
      if (!params.scheduledAt) {
        throw new ValidationError("scheduledAt timestamp is required when scheduling a post");
      }
      const scheduledDate = new Date(params.scheduledAt);
      if (Number.isNaN(scheduledDate.getTime()) || scheduledDate <= now) {
        throw new ValidationError("scheduledAt must be a valid future date");
      }
      post.status = "scheduled";
      post.scheduledAt = scheduledDate;
      post.reviewedBy = params.adminUserId;
      post.reviewedAt = now;
      post.publishedBy = params.adminUserId;
      break;
    }
    case "unpublish":
      post.status = "draft";
      post.scheduledAt = null;
      break;
    case "archive":
      post.status = "archived";
      post.scheduledAt = null;
      break;
  }

  await post.save();

  await recordActivity({
    userId: params.adminUserId,
    action: `admin.blog.${params.action}`,
    resourceType: "blog",
    resourceId: post._id.toString(),
    resourceName: post.title,
    status: "success",
    details: { newStatus: post.status, humanConfirmed: params.humanConfirmed },
  });

  const categoryMap = await getCategoryMap();
  return serializeBlogPost(post, categoryMap);
}

export async function deleteBlogPost(adminUserId: string, postId: string) {
  await connectDB();
  if (!mongoose.isValidObjectId(postId)) {
    throw new ValidationError("Invalid blog post ID");
  }
  const post = await BlogPostModel.findByIdAndDelete(postId).lean();
  if (!post) {
    throw new NotFoundError("Blog post not found");
  }
  await BlogRevisionModel.deleteMany({ postId: post._id });

  await recordActivity({
    userId: adminUserId,
    action: "admin.blog.deleted",
    resourceType: "blog",
    resourceId: postId,
    resourceName: post.title,
    status: "success",
  });

  return { deleted: true, id: postId };
}

export async function listBlogRevisions(postId: string) {
  await connectDB();
  if (!mongoose.isValidObjectId(postId)) {
    throw new ValidationError("Invalid blog post ID");
  }
  const revisions = await BlogRevisionModel.find({
    postId: new mongoose.Types.ObjectId(postId),
  })
    .sort({ version: -1 })
    .limit(50)
    .lean();

  return revisions.map((r) => ({
    id: r._id.toString(),
    postId: r.postId.toString(),
    version: r.version,
    title: r.title,
    excerpt: r.excerpt,
    editedBy: r.editedBy,
    changeSummary: r.changeSummary,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function restoreBlogRevision(params: {
  adminUserId: string;
  postId: string;
  revisionId: string;
}) {
  await connectDB();
  if (!mongoose.isValidObjectId(params.postId) || !mongoose.isValidObjectId(params.revisionId)) {
    throw new ValidationError("Invalid blog post or revision ID");
  }

  const revision = await BlogRevisionModel.findOne({
    _id: new mongoose.Types.ObjectId(params.revisionId),
    postId: new mongoose.Types.ObjectId(params.postId),
  }).lean();

  if (!revision) {
    throw new NotFoundError("Revision not found");
  }

  return updateBlogPost({
    adminUserId: params.adminUserId,
    postId: params.postId,
    title: revision.title,
    excerpt: revision.excerpt,
    contentJson: revision.contentJson,
    contentHtml: revision.contentHtml,
    changeSummary: `Restored revision v${revision.version}`,
  });
}

export async function listBlogCategories() {
  await connectDB();
  const docs = await BlogCategoryModel.find().sort({ name: 1 }).lean();
  return docs.map((c) => ({
    id: c._id.toString(),
    name: c.name,
    slug: c.slug,
    description: c.description,
  }));
}

export async function createBlogCategory(params: {
  adminUserId: string;
  name: string;
  slug?: string;
  description?: string;
}) {
  await connectDB();
  const slug = normalizeSlug(params.slug?.trim() || params.name);
  if (!slug) throw new ValidationError("Category slug is required");
  const existing = await BlogCategoryModel.findOne({ slug }).lean();
  if (existing) throw new ConflictError(`Category '${slug}' already exists`);

  const doc = await BlogCategoryModel.create({
    name: params.name.trim(),
    slug,
    description: (params.description ?? "").trim(),
  });

  await recordActivity({
    userId: params.adminUserId,
    action: "admin.blog.category_created",
    resourceType: "blog",
    resourceId: doc._id.toString(),
    resourceName: doc.name,
    status: "success",
  });

  return { id: doc._id.toString(), name: doc.name, slug: doc.slug, description: doc.description };
}

export async function deleteBlogCategory(adminUserId: string, id: string) {
  await connectDB();
  if (!mongoose.isValidObjectId(id)) throw new ValidationError("Invalid category ID");
  const deleted = await BlogCategoryModel.findByIdAndDelete(id).lean();
  if (!deleted) throw new NotFoundError("Category not found");
  await BlogPostModel.updateMany(
    { categoryIds: deleted._id },
    { $pull: { categoryIds: deleted._id } },
  );
  await recordActivity({
    userId: adminUserId,
    action: "admin.blog.category_deleted",
    resourceType: "blog",
    resourceId: id,
    resourceName: deleted.name,
    status: "success",
  });
  return { deleted: true };
}

export async function listBlogTags() {
  await connectDB();
  const docs = await BlogTagModel.find().sort({ name: 1 }).lean();
  return docs.map((t) => ({ id: t._id.toString(), name: t.name, slug: t.slug }));
}

export async function publishDueScheduledPosts(): Promise<number> {
  await connectDB();
  const now = new Date();
  const duePosts = await BlogPostModel.find({
    status: "scheduled",
    scheduledAt: { $lte: now },
    reviewedBy: { $ne: null },
  });

  for (const post of duePosts) {
    post.status = "published";
    post.publishedAt = post.scheduledAt ?? now;
    post.scheduledAt = null;
    await post.save();
  }

  return duePosts.length;
}

// Public read queries (strictly published only)
export async function listPublishedBlogPosts(options?: {
  page?: number;
  pageSize?: number;
  categorySlug?: string;
  tagSlug?: string;
}) {
  if (!process.env.MONGODB_URI) {
    return { posts: [], total: 0, page: 1, pageSize: 12, categories: [], tags: [] };
  }

  try {
    await connectDB();
    const page = Math.max(options?.page ?? 1, 1);
    const pageSize = Math.min(Math.max(options?.pageSize ?? 12, 1), 50);

    const query: Record<string, unknown> = { status: "published" };

    if (options?.categorySlug) {
      const cat = await BlogCategoryModel.findOne({
        slug: options.categorySlug.toLowerCase(),
      }).lean();
      if (!cat) {
        const [categories, tags] = await Promise.all([listBlogCategories(), listBlogTags()]);
        return { posts: [], total: 0, page, pageSize, categories, tags };
      }
      query.categoryIds = cat._id;
    }

    if (options?.tagSlug) {
      const tag = await BlogTagModel.findOne({ slug: options.tagSlug.toLowerCase() }).lean();
      const targetName = tag?.name ?? options.tagSlug;
      query.tags = new RegExp(`^${targetName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
    }

    const [posts, total, categoryMap, categories, tags] = await Promise.all([
      BlogPostModel.find(query)
        .sort({ publishedAt: -1, createdAt: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean(),
      BlogPostModel.countDocuments(query),
      getCategoryMap(),
      listBlogCategories(),
      listBlogTags(),
    ]);

    return {
      posts: posts.map((p) => serializeBlogPost(p as BlogPostDocument, categoryMap)),
      total,
      page,
      pageSize,
      categories,
      tags,
    };
  } catch {
    return { posts: [], total: 0, page: 1, pageSize: 12, categories: [], tags: [] };
  }
}

export async function getPublishedBlogPostBySlug(slug: string) {
  if (!process.env.MONGODB_URI) return null;

  try {
    await connectDB();
    const [post, categoryMap] = await Promise.all([
      BlogPostModel.findOne({ slug: slug.toLowerCase(), status: "published" }).lean(),
      getCategoryMap(),
    ]);
    if (!post) return null;

    const sanitizedHtml = injectHeadingIds(sanitizeRichHtml(post.contentHtml ?? ""));
    const relatedDocs = await BlogPostModel.find({
      _id: { $ne: post._id },
      status: "published",
      ...(post.categoryIds.length > 0 ? { categoryIds: { $in: post.categoryIds } } : {}),
    })
      .sort({ publishedAt: -1 })
      .limit(3)
      .lean();

    return {
      post: {
        ...serializeBlogPost(post as BlogPostDocument, categoryMap),
        contentHtml: sanitizedHtml,
      },
      related: relatedDocs.map((r) => serializeBlogPost(r as BlogPostDocument, categoryMap)),
    };
  } catch {
    return null;
  }
}
