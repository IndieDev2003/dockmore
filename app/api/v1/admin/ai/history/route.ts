import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import { getAIUsageSummary, listAIGenerations } from "@/modules/ai/ai.service";

export async function GET(request: Request) {
  try {
    await requireAdminPermission("ai_tools", request);
    const limitParam = new URL(request.url).searchParams.get("limit");
    const limit = limitParam ? Number.parseInt(limitParam, 10) : 40;
    const [generations, usage] = await Promise.all([
      listAIGenerations(Number.isNaN(limit) ? 40 : limit),
      getAIUsageSummary(),
    ]);
    return apiOk({ generations, usage });
  } catch (error) {
    return handleApiError(error);
  }
}
