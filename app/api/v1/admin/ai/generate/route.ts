import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import { runAIGeneration } from "@/modules/ai/ai.service";
import { AI_PROVIDER_IDS } from "@/providers/ai/contracts";

const generateSchema = z.object({
  operation: z.enum([
    "outline",
    "draft",
    "expand",
    "rewrite",
    "seo",
    "faq",
    "technical_doc",
    "help_article",
  ]),
  topic: z.string().trim().min(2).max(500),
  audience: z.string().max(200).optional(),
  keywords: z.string().max(300).optional(),
  instructions: z.string().max(4000).optional(),
  provider: z.enum(AI_PROVIDER_IDS).optional(),
  model: z.string().max(120).optional(),
  maxTokens: z.number().int().min(128).max(16000).optional(),
  temperature: z.number().min(0).max(1.2).optional(),
  blogPostId: z.string().nullable().optional(),
});

export async function POST(request: Request) {
  try {
    const ctx = await requireAdminPermission("ai_tools", request);
    const body: unknown = await request.json();
    const parsed = generateSchema.parse(body);

    const generation = await runAIGeneration({
      adminUserId: ctx.user.id,
      ...parsed,
    });

    return apiOk({ generation }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
