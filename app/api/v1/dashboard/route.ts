import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireSession } from "@/lib/auth/session";
import { getDashboardSummary } from "@/modules/dashboard/dashboard.service";

export async function GET(request: Request) {
  try {
    const { user } = await requireSession(request);
    const summary = await getDashboardSummary(user.id);
    return apiOk(summary);
  } catch (error) {
    return handleApiError(error);
  }
}
