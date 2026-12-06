import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireSession } from "@/lib/auth/session";
import { updateConnectionSchema } from "@/lib/validation/schemas";
import {
  disconnectUserConnection,
  getUserConnection,
  updateUserConnection,
} from "@/modules/connections/connection.service";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { user } = await requireSession(request);
    const { id } = await context.params;
    const connection = await getUserConnection(user.id, id);
    return apiOk({ connection });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { user } = await requireSession(request);
    const { id } = await context.params;
    const body: unknown = await request.json();
    const parsed = updateConnectionSchema.parse(body);

    const connection = await updateUserConnection({
      userId: user.id,
      connectionId: id,
      name: parsed.name,
      config: parsed.config,
    });

    return apiOk({ connection });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { user } = await requireSession(request);
    const { id } = await context.params;
    const result = await disconnectUserConnection(user.id, id);
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
