import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import { listPromptTemplates, updatePromptTemplate } from "@/modules/ai/ai.service";

const updateTemplateSchema = z.object({
  key: z.enum([
    "outline",
    "draft",
    "expand",
    "rewrite",
    "seo",
    "faq",
    "technical_doc",
    "help_article",
  ]),
  name: z.string().trim().min(2).max(120).optional(),
  systemPrompt: z.string().trim().min(10).max(8000),
  userPromptTemplate: z.string().trim().min(5).max(4000),
});

export async function GET(request: Request) {
  try {
    await requireAdminPermission("ai_tools", request);
    const templates = await listPromptTemplates();
    return apiOk({ templates });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await requireAdminPermission("ai_tools", request);
    const body: unknown = await request.json();
    const parsed = updateTemplateSchema.parse(body);
    const template = await updatePromptTemplate(ctx.user.id, parsed.key, {
      name: parsed.name,
      systemPrompt: parsed.systemPrompt,
      userPromptTemplate: parsed.userPromptTemplate,
    });
    return apiOk({ template });
  } catch (error) {
    return handleApiError(error);
  }
}
