import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import { transitionBlogPostStatus } from "@/modules/blogs/blog.service";

const publishSchema = z.object({
  action: z.enum(["submit_review", "publish", "schedule", "unpublish", "archive"]),
  scheduledAt: z.string().nullable().optional(),
  humanConfirmed: z.boolean().default(false),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAdminPermission("blog_management", request);
    const { id } = await context.params;
    const body: unknown = await request.json();
    const parsed = publishSchema.parse(body);

    const post = await transitionBlogPostStatus({
      adminUserId: ctx.user.id,
      postId: id,
      action: parsed.action,
      scheduledAt: parsed.scheduledAt,
      humanConfirmed: parsed.humanConfirmed,
    });

    return apiOk({ post });
  } catch (error) {
    return handleApiError(error);
  }
}
