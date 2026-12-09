import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { enforceApiRateLimit } from "@/lib/security/rate-limit";
import { recordHelpArticleFeedback } from "@/modules/help/help.service";

const feedbackSchema = z.object({
  slug: z.string().trim().min(1).max(160),
  helpful: z.boolean(),
});

export async function POST(request: Request) {
  try {
    await enforceApiRateLimit(request, "help-feedback", undefined, {
      limit: 30,
      windowSeconds: 300,
    });
    const body: unknown = await request.json();
    const parsed = feedbackSchema.parse(body);
    const result = await recordHelpArticleFeedback(parsed.slug, parsed.helpful);
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
