import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireSession } from "@/lib/auth/session";
import { getConnectionSyncStatus, runConnectionSync } from "@/modules/indexing/indexing.service";

export async function GET(
  request: Request,
  context: { params: Promise<{ connectionId: string }> },
) {
  try {
    const { user } = await requireSession(request);
    const { connectionId } = await context.params;
    const status = await getConnectionSyncStatus(user.id, connectionId);
    return apiOk(status);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ connectionId: string }> },
) {
  try {
    const { user } = await requireSession(request);
    const { connectionId } = await context.params;
    let forceFull = false;
    try {
      const body = (await request.json()) as { forceFull?: boolean };
      forceFull = Boolean(body?.forceFull);
    } catch {
      // Optional JSON body
    }

    const result = await runConnectionSync({
      userId: user.id,
      connectionId,
      mode: "manual",
      forceFull,
    });
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
