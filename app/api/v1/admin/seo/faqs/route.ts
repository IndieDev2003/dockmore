import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import { deleteFAQ, listAdminFAQs, upsertFAQ } from "@/modules/seo/seo.service";

const upsertFaqSchema = z.object({
  id: z.string().optional(),
  question: z.string().trim().min(3).max(300),
  answer: z.string().trim().min(5).max(3000),
  category: z.string().trim().min(1).max(80).optional(),
  order: z.number().int().min(0).max(1000).optional(),
  published: z.boolean().optional(),
});

export async function GET(request: Request) {
  try {
    await requireAdminPermission("seo_management", request);
    const faqs = await listAdminFAQs();
    return apiOk({ faqs });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireAdminPermission("seo_management", request);
    const body: unknown = await request.json();
    const parsed = upsertFaqSchema.parse(body);
    const faq = await upsertFAQ(ctx.user.id, parsed);
    return apiOk({ faq }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await requireAdminPermission("seo_management", request);
    const body: unknown = await request.json();
    const parsed = upsertFaqSchema.parse(body);
    const faq = await upsertFAQ(ctx.user.id, parsed);
    return apiOk({ faq });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const ctx = await requireAdminPermission("seo_management", request);
    const id = new URL(request.url).searchParams.get("id") ?? "";
    const result = await deleteFAQ(ctx.user.id, id);
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
