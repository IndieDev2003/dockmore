import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireSession } from "@/lib/auth/session";
import { createConnectionSchema } from "@/lib/validation/schemas";
import { createS3Connection, listUserConnections } from "@/modules/connections/connection.service";

export async function GET(request: Request) {
  try {
    const { user } = await requireSession(request);
    const connections = await listUserConnections(user.id);
    return apiOk({ connections });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const { user } = await requireSession(request);
    const body: unknown = await request.json();
    const parsed = createConnectionSchema.parse(body);

    const result = await createS3Connection({
      userId: user.id,
      name: parsed.name,
      config: parsed.config,
    });

    return apiOk(result, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
