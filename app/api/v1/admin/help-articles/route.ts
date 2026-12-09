import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import { createHelpArticle, listAdminHelpArticles } from "@/modules/help/help.service";

const createArticleSchema = z.object({
  title: z.string().trim().min(2).max(200),
  slug: z.string().trim().max(140).optional(),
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

export async function GET(request: Request) {
  try {
    await requireAdminPermission("support_tickets", request);
    const articles = await listAdminHelpArticles();
    return apiOk({ articles });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireAdminPermission("support_tickets", request);
    const body: unknown = await request.json();
    const parsed = createArticleSchema.parse(body);
    const article = await createHelpArticle({
      adminUserId: ctx.user.id,
      ...parsed,
    });
    return apiOk({ article }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
