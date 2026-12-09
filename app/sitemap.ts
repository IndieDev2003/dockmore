import type { MetadataRoute } from "next";
import {
  COMPARISON_PAGES,
  DEFAULT_HELP_ARTICLES,
  FEATURE_PAGES,
  PROVIDER_PAGES,
} from "@/config/site";
import { connectDB } from "@/lib/db/mongoose";
import { buildCanonicalUrl } from "@/lib/seo/metadata";
import { BlogPostModel } from "@/models/blog-post.model";
import { HelpArticleModel } from "@/models/help-article.model";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticPaths = [
    "/",
    "/features",
    "/pricing",
    "/about",
    "/contact",
    "/faq",
    "/help",
    "/help/articles",
    "/blogs",
    "/integrations",
    "/providers",
    "/solutions",
    "/compare",
    "/support",
    "/status",
    "/docs",
    "/terms",
    "/privacy",
    "/refund-policy",
    "/cancellation-policy",
    "/shipping-delivery",
    ...FEATURE_PAGES.map((f) => `/features/${f.slug}`),
    ...PROVIDER_PAGES.map((p) => `/integrations/${p.slug}`),
    ...COMPARISON_PAGES.map((c) => `/compare/${c.slug}`),
  ];

  const entries: MetadataRoute.Sitemap = staticPaths.map((path) => ({
    url: buildCanonicalUrl(path),
    changeFrequency: path === "/" || path === "/blogs" ? "weekly" : "monthly",
    priority: path === "/" ? 1 : path === "/pricing" || path === "/features" ? 0.9 : 0.7,
  }));

  const helpSlugsSeen = new Set<string>();

  if (process.env.MONGODB_URI) {
    try {
      await connectDB();
      const [publishedPosts, publishedHelp] = await Promise.all([
        BlogPostModel.find({ status: "published", "seo.noIndex": { $ne: true } })
          .select("slug updatedAt publishedAt")
          .lean(),
        HelpArticleModel.find({ status: "published", "seo.noIndex": { $ne: true } })
          .select("slug updatedAt")
          .lean(),
      ]);

      for (const post of publishedPosts) {
        entries.push({
          url: buildCanonicalUrl(`/blogs/${post.slug}`),
          lastModified: post.updatedAt ?? post.publishedAt ?? undefined,
          changeFrequency: "weekly",
          priority: 0.75,
        });
      }

      for (const article of publishedHelp) {
        helpSlugsSeen.add(article.slug);
        entries.push({
          url: buildCanonicalUrl(`/help/articles/${article.slug}`),
          lastModified: article.updatedAt ?? undefined,
          changeFrequency: "monthly",
          priority: 0.7,
        });
      }
    } catch {
      // Allow static build to succeed gracefully when DB is offline
    }
  }

  for (const fallbackArticle of DEFAULT_HELP_ARTICLES) {
    if (!helpSlugsSeen.has(fallbackArticle.slug)) {
      entries.push({
        url: buildCanonicalUrl(`/help/articles/${fallbackArticle.slug}`),
        changeFrequency: "monthly",
        priority: 0.65,
      });
    }
  }

  return entries;
}
