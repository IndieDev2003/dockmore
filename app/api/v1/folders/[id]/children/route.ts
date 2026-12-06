import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireSession } from "@/lib/auth/session";
import { ValidationError } from "@/lib/errors";
import { listConnectionFiles } from "@/modules/files/file.service";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { user } = await requireSession(request);
    const { id } = await context.params;
    const parentId = decodeURIComponent(id);
    const { searchParams } = new URL(request.url);
    const connectionId = searchParams.get("connectionId")?.trim();
    if (!connectionId) {
      throw new ValidationError("connectionId query parameter is required");
    }

    const pageToken = searchParams.get("pageToken")?.trim() || undefined;
    const pageSize = Number.parseInt(searchParams.get("pageSize") ?? "100", 10);

    const result = await listConnectionFiles({
      userId: user.id,
      connectionId,
      parentId: parentId === "root" ? undefined : parentId,
      pageToken,
      pageSize: Number.isNaN(pageSize) ? 100 : pageSize,
    });

    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
