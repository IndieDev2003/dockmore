import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import type { BlogPostStatus } from "@/models/blog-post.model";
import { createBlogPost, listAdminBlogPosts } from "@/modules/blogs/blog.service";

const seoSchema = z.object({
  title: z.string().max(160).optional(),
  description: z.string().max(320).optional(),
  canonicalUrl: z.string().nullable().optional(),
  focusKeyword: z.string().nullable().optional(),
  keywords: z.array(z.string().max(60)).max(20).optional(),
  ogTitle: z.string().nullable().optional(),
  ogDescription: z.string().nullable().optional(),
  ogImage: z.string().nullable().optional(),
  noIndex: z.boolean().optional(),
});

const createPostSchema = z.object({
  title: z.string().trim().min(2).max(200),
  slug: z.string().trim().max(140).optional(),
  excerpt: z.string().max(500).optional(),
  contentJson: z.record(z.string(), z.unknown()).optional(),
  contentHtml: z.string().optional(),
  featuredImage: z.string().nullable().optional(),
  categoryIds: z.array(z.string()).max(10).optional(),
  tags: z.array(z.string().max(60)).max(20).optional(),
  seo: seoSchema.optional(),
  aiAssisted: z.boolean().optional(),
});

export async function GET(request: Request) {
  try {
    await requireAdminPermission("blog_management", request);
    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status") as BlogPostStatus | null;
    const search = searchParams.get("search") ?? undefined;
    const posts = await listAdminBlogPosts({
      status: statusParam || undefined,
      search,
    });
    return apiOk({ posts });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireAdminPermission("blog_management", request);
    const body: unknown = await request.json();
    const parsed = createPostSchema.parse(body);

    const post = await createBlogPost({
      adminUserId: ctx.user.id,
      authorName: ctx.user.name,
      ...parsed,
    });
    return apiOk({ post }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
