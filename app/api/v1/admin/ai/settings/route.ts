import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import { getAISettings, updateAISettings } from "@/modules/ai/ai.service";
import { AI_PROVIDER_IDS } from "@/providers/ai/contracts";

const updateSettingsSchema = z.object({
  defaultProvider: z.enum(AI_PROVIDER_IDS).optional(),
  defaultModel: z.string().trim().min(2).max(120).optional(),
  allowedModels: z.array(z.string().trim().min(1).max(120)).max(30).optional(),
  maxOutputTokens: z.number().int().min(256).max(16000).optional(),
  monthlyTokenBudget: z.number().int().min(10_000).optional(),
  monthlyCostBudgetUsd: z.number().min(1).optional(),
  temperature: z.number().min(0).max(1.2).optional(),
});

export async function GET(request: Request) {
  try {
    await requireAdminPermission("ai_tools", request);
    const settings = await getAISettings();
    return apiOk({ settings });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await requireAdminPermission("system_settings", request);
    const body: unknown = await request.json();
    const parsed = updateSettingsSchema.parse(body);
    const settings = await updateAISettings(ctx.user.id, parsed);
    return apiOk({ settings });
  } catch (error) {
    return handleApiError(error);
  }
}
