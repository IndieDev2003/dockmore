import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireSession } from "@/lib/auth/session";
import { bulkDeleteItems } from "@/modules/files/file.service";

const bulkDeleteSchema = z.object({
  items: z
    .array(
      z.object({
        connectionId: z.string().trim().min(1),
        providerFileId: z.string().trim().min(1),
      }),
    )
    .min(1)
    .max(100),
});

export async function POST(request: Request) {
  try {
    const { user } = await requireSession(request);
    const body: unknown = await request.json();
    const parsed = bulkDeleteSchema.parse(body);

    const report = await bulkDeleteItems({
      userId: user.id,
      items: parsed.items,
    });
    return apiOk(report);
  } catch (error) {
    return handleApiError(error);
  }
}
