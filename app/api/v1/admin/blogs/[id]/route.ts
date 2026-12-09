import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import { deleteBlogPost, getAdminBlogPostById, updateBlogPost } from "@/modules/blogs/blog.service";

const updatePostSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  slug: z.string().trim().min(1).max(140).optional(),
  excerpt: z.string().max(500).optional(),
  contentJson: z.record(z.string(), z.unknown()).optional(),
  contentHtml: z.string().optional(),
  featuredImage: z.string().nullable().optional(),
  categoryIds: z.array(z.string()).max(10).optional(),
  tags: z.array(z.string().max(60)).max(20).optional(),
  seo: z
    .object({
      title: z.string().max(160).optional(),
      description: z.string().max(320).optional(),
      canonicalUrl: z.string().nullable().optional(),
      focusKeyword: z.string().nullable().optional(),
      keywords: z.array(z.string().max(60)).max(20).optional(),
      ogTitle: z.string().nullable().optional(),
      ogDescription: z.string().nullable().optional(),
      ogImage: z.string().nullable().optional(),
      noIndex: z.boolean().optional(),
    })
    .optional(),
  aiAssisted: z.boolean().optional(),
  changeSummary: z.string().max(200).optional(),
  moveToReview: z.boolean().optional(),
});

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdminPermission("blog_management", request);
    const { id } = await context.params;
    const post = await getAdminBlogPostById(id);
    return apiOk({ post });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAdminPermission("blog_management", request);
    const { id } = await context.params;
    const body: unknown = await request.json();
    const parsed = updatePostSchema.parse(body);

    const post = await updateBlogPost({
      adminUserId: ctx.user.id,
      postId: id,
      ...parsed,
    });
    return apiOk({ post });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAdminPermission("blog_management", request);
    const { id } = await context.params;
    const result = await deleteBlogPost(ctx.user.id, id);
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
