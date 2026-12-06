import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireSession } from "@/lib/auth/session";
import { createFolderSchema } from "@/lib/validation/schemas";
import { createFolder } from "@/modules/files/file.service";

export async function POST(request: Request) {
  try {
    const { user } = await requireSession(request);
    const body: unknown = await request.json();
    const parsed = createFolderSchema.parse(body);

    const folder = await createFolder({
      userId: user.id,
      connectionId: parsed.connectionId,
      parentId: parsed.parentId,
      name: parsed.name,
    });

    return apiOk({ folder }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
