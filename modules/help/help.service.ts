import mongoose from "mongoose";
import { DEFAULT_HELP_ARTICLES } from "@/config/site";
import { connectDB } from "@/lib/db/mongoose";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { injectHeadingIds, sanitizeRichHtml } from "@/lib/security/sanitize";
import { HelpArticleModel } from "@/models/help-article.model";
import { recordActivity } from "@/modules/activity/activity.service";
import { normalizeSlug } from "@/modules/blogs/blog.service";

export async function listPublicHelpArticles(options?: { search?: string; category?: string }) {
  const fallback = DEFAULT_HELP_ARTICLES.map((a) => ({
    id: `default-${a.slug}`,
    slug: a.slug,
    title: a.title,
    excerpt: a.excerpt,
    category: a.category,
    tags: a.tags,
    contentHtml: injectHeadingIds(sanitizeRichHtml(a.contentHtml)),
    helpfulCount: 0,
    notHelpfulCount: 0,
    updatedAt: null as string | null,
    isFallback: true,
  }));

  if (!process.env.MONGODB_URI) {
    return filterHelpList(fallback, options);
  }

  try {
    await connectDB();
    const docs = await HelpArticleModel.find({ status: "published" })
      .sort({ updatedAt: -1 })
      .lean();

    const dbSlugs = new Set(docs.map((d) => d.slug));
    const dbArticles = docs.map((d) => ({
      id: d._id.toString(),
      slug: d.slug,
      title: d.title,
      excerpt: d.excerpt,
      category: d.category,
      tags: d.tags,
      contentHtml: injectHeadingIds(sanitizeRichHtml(d.contentHtml)),
      helpfulCount: d.helpfulCount,
      notHelpfulCount: d.notHelpfulCount,
      updatedAt: d.updatedAt.toISOString(),
      isFallback: false,
    }));

    const combined = [...dbArticles, ...fallback.filter((f) => !dbSlugs.has(f.slug))];
    return filterHelpList(combined, options);
  } catch {
    return filterHelpList(fallback, options);
  }
}

function filterHelpList<
  T extends { title: string; excerpt: string; category: string; tags: string[] },
>(items: T[], options?: { search?: string; category?: string }): T[] {
  let result = items;
  if (options?.category?.trim()) {
    const cat = options.category.trim().toLowerCase();
    result = result.filter((item) => item.category.toLowerCase() === cat);
  }
  if (options?.search?.trim()) {
    const q = options.search.trim().toLowerCase();
    result = result.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.excerpt.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q)),
    );
  }
  return result;
}

export async function getPublicHelpArticleBySlug(slug: string) {
  const all = await listPublicHelpArticles();
  const article = all.find((item) => item.slug === slug.toLowerCase());
  if (!article) return null;
  const related = all
    .filter((item) => item.slug !== article.slug && item.category === article.category)
    .slice(0, 3);
  return { article, related };
}

export async function recordHelpArticleFeedback(slug: string, helpful: boolean) {
  await connectDB();
  const existing = await HelpArticleModel.findOne({
    slug: slug.toLowerCase(),
    status: "published",
  });

  if (!existing) {
    return { recorded: false };
  }

  if (helpful) {
    existing.helpfulCount += 1;
  } else {
    existing.notHelpfulCount += 1;
  }
  await existing.save();

  return {
    recorded: true,
    helpfulCount: existing.helpfulCount,
    notHelpfulCount: existing.notHelpfulCount,
  };
}

export async function listAdminHelpArticles() {
  await connectDB();
  const docs = await HelpArticleModel.find().sort({ updatedAt: -1 }).limit(100).lean();
  return docs.map((d) => ({
    id: d._id.toString(),
    title: d.title,
    slug: d.slug,
    excerpt: d.excerpt,
    category: d.category,
    tags: d.tags,
    contentJson: d.contentJson,
    contentHtml: d.contentHtml,
    status: d.status,
    seo: d.seo,
    helpfulCount: d.helpfulCount,
    notHelpfulCount: d.notHelpfulCount,
    revisionCount: d.revisions.length,
    publishedAt: d.publishedAt ? d.publishedAt.toISOString() : null,
    updatedAt: d.updatedAt.toISOString(),
  }));
}

export async function createHelpArticle(params: {
  adminUserId: string;
  title: string;
  slug?: string;
  excerpt?: string;
  category?: string;
  tags?: string[];
  contentJson?: Record<string, unknown>;
  contentHtml?: string;
  status?: "draft" | "published" | "archived";
  seo?: { title?: string; description?: string; noIndex?: boolean };
}) {
  await connectDB();
  const slug = normalizeSlug(params.slug?.trim() || params.title);
  if (!slug) throw new ValidationError("Valid title or slug is required");

  const dup = await HelpArticleModel.findOne({ slug }).select("_id").lean();
  if (dup) throw new ConflictError(`Help article '${slug}' already exists`);

  const sanitizedHtml = injectHeadingIds(sanitizeRichHtml(params.contentHtml ?? ""));
  const status = params.status ?? "draft";

  const doc = await HelpArticleModel.create({
    title: params.title.trim(),
    slug,
    excerpt: (params.excerpt ?? "").trim(),
    category: params.category?.trim() || "General",
    tags: params.tags ?? [],
    contentJson: params.contentJson ?? { type: "doc", content: [] },
    contentHtml: sanitizedHtml,
    status,
    seo: {
      title: params.seo?.title ?? "",
      description: params.seo?.description ?? "",
      noIndex: params.seo?.noIndex ?? false,
    },
    revisions: [
      {
        version: 1,
        title: params.title.trim(),
        contentHtml: sanitizedHtml,
        editedBy: params.adminUserId,
        editedAt: new Date(),
      },
    ],
    authorId: params.adminUserId,
    publishedAt: status === "published" ? new Date() : null,
  });

  await recordActivity({
    userId: params.adminUserId,
    action: "admin.help_article.created",
    resourceType: "help",
    resourceId: doc._id.toString(),
    resourceName: doc.title,
    status: "success",
  });

  return { id: doc._id.toString(), slug: doc.slug, status: doc.status };
}

export async function updateHelpArticle(params: {
  adminUserId: string;
  id: string;
  title?: string;
  slug?: string;
  excerpt?: string;
  category?: string;
  tags?: string[];
  contentJson?: Record<string, unknown>;
  contentHtml?: string;
  status?: "draft" | "published" | "archived";
  seo?: { title?: string; description?: string; noIndex?: boolean };
}) {
  await connectDB();
  if (!mongoose.isValidObjectId(params.id)) {
    throw new ValidationError("Invalid help article ID");
  }
  const doc = await HelpArticleModel.findById(params.id);
  if (!doc) throw new NotFoundError("Help article not found");

  if (params.slug !== undefined) {
    const nextSlug = normalizeSlug(params.slug);
    if (!nextSlug) throw new ValidationError("Slug cannot be empty");
    if (nextSlug !== doc.slug) {
      const conflict = await HelpArticleModel.findOne({
        slug: nextSlug,
        _id: { $ne: doc._id },
      }).lean();
      if (conflict) throw new ConflictError(`Slug '${nextSlug}' already exists`);
      doc.slug = nextSlug;
    }
  }
  if (params.title !== undefined) doc.title = params.title.trim();
  if (params.excerpt !== undefined) doc.excerpt = params.excerpt.trim();
  if (params.category !== undefined) doc.category = params.category.trim();
  if (params.tags !== undefined) doc.tags = params.tags;
  if (params.contentJson !== undefined) doc.contentJson = params.contentJson;
  if (params.contentHtml !== undefined) {
    doc.contentHtml = injectHeadingIds(sanitizeRichHtml(params.contentHtml));
  }
  if (params.seo !== undefined) {
    doc.seo = { ...doc.seo, ...params.seo };
  }
  if (params.status !== undefined) {
    doc.status = params.status;
    if (params.status === "published" && !doc.publishedAt) {
      doc.publishedAt = new Date();
    }
  }

  const nextRev = (doc.revisions.at(-1)?.version ?? 0) + 1;
  doc.revisions.push({
    version: nextRev,
    title: doc.title,
    contentHtml: doc.contentHtml,
    editedBy: params.adminUserId,
    editedAt: new Date(),
  });
  await doc.save();

  await recordActivity({
    userId: params.adminUserId,
    action: "admin.help_article.updated",
    resourceType: "help",
    resourceId: doc._id.toString(),
    resourceName: doc.title,
    status: "success",
  });

  return { id: doc._id.toString(), slug: doc.slug, status: doc.status };
}

export async function deleteHelpArticle(adminUserId: string, id: string) {
  await connectDB();
  if (!mongoose.isValidObjectId(id)) {
    throw new ValidationError("Invalid help article ID");
  }
  const deleted = await HelpArticleModel.findByIdAndDelete(id).lean();
  if (!deleted) throw new NotFoundError("Help article not found");

  await recordActivity({
    userId: adminUserId,
    action: "admin.help_article.deleted",
    resourceType: "help",
    resourceId: id,
    resourceName: deleted.title,
    status: "success",
  });

  return { deleted: true };
}
