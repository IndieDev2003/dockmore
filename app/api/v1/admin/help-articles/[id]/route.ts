import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import { deleteHelpArticle, updateHelpArticle } from "@/modules/help/help.service";

const updateArticleSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  slug: z.string().trim().min(1).max(140).optional(),
  excerpt: z.string().max(500).optional(),
  category: z.string().max(80).optional(),
  tags: z.array(z.string().max(60)).max(20).optional(),
  contentJson: z.record(z.string(), z.unknown()).optional(),
  contentHtml: z.string().optional(),
  status: z.enum(["draft", "published", "archived"]).optional(),
  seo: z
    .object({
      title: z.string().max(160).optional(),
      description: z.string().max(320).optional(),
      noIndex: z.boolean().optional(),
    })
    .optional(),
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAdminPermission("support_tickets", request);
    const { id } = await context.params;
    const body: unknown = await request.json();
    const parsed = updateArticleSchema.parse(body);
    const article = await updateHelpArticle({
      adminUserId: ctx.user.id,
      id,
      ...parsed,
    });
    return apiOk({ article });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAdminPermission("support_tickets", request);
    const { id } = await context.params;
    const result = await deleteHelpArticle(ctx.user.id, id);
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
