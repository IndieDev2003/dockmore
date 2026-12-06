import { apiOk, handleApiError } from "@/lib/api/handler";
import { handleBillingWebhook } from "@/modules/billing/billing.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ provider: string }> },
) {
  try {
    const { provider } = await context.params;
    const rawBody = await request.text();
    const headers: Record<string, string | undefined> = {};
    request.headers.forEach((value, key) => {
      headers[key] = value;
    });

    const result = await handleBillingWebhook({
      provider,
      rawBody,
      headers,
    });
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
