import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import { listBlogRevisions, restoreBlogRevision } from "@/modules/blogs/blog.service";

const restoreSchema = z.object({
  revisionId: z.string().trim().min(1),
});

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdminPermission("blog_management", request);
    const { id } = await context.params;
    const revisions = await listBlogRevisions(id);
    return apiOk({ revisions });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAdminPermission("blog_management", request);
    const { id } = await context.params;
    const body: unknown = await request.json();
    const parsed = restoreSchema.parse(body);

    const post = await restoreBlogRevision({
      adminUserId: ctx.user.id,
      postId: id,
      revisionId: parsed.revisionId,
    });
    return apiOk({ post });
  } catch (error) {
    return handleApiError(error);
  }
}
