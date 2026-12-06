import { apiOk, handleApiError } from "@/lib/api/handler";
import { listActivePlans } from "@/modules/entitlements/entitlement.service";

export async function GET() {
  try {
    const plans = await listActivePlans();
    return apiOk({ plans });
  } catch (error) {
    return handleApiError(error);
  }
}
