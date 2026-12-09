import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import {
  getSEOSettings,
  listSitePages,
  updateSEOSettings,
  upsertSitePage,
} from "@/modules/seo/seo.service";

const updateSeoSchema = z.object({
  defaultTitle: z.string().trim().min(2).max(160).optional(),
  defaultDescription: z.string().trim().min(5).max(320).optional(),
  defaultOgImage: z.string().nullable().optional(),
  canonicalBaseUrl: z.string().max(200).optional(),
  allowIndexing: z.boolean().optional(),
  customRobotsRules: z.string().max(2000).optional(),
  redirects: z
    .array(
      z.object({
        from: z.string().trim().min(1).max(200),
        to: z.string().trim().min(1).max(200),
        permanent: z.boolean(),
      }),
    )
    .max(100)
    .optional(),
  gatewayOnboardingStatus: z
    .object({
      stripe: z.enum(["not_started", "in_review", "active"]),
      razorpay: z.enum(["not_started", "in_review", "active"]),
    })
    .optional(),
  sitePage: z
    .object({
      path: z.string().trim().min(1).max(200),
      title: z.string().trim().min(2).max(160),
      description: z.string().trim().min(5).max(320),
      ogImage: z.string().nullable().optional(),
      noIndex: z.boolean().optional(),
    })
    .optional(),
});

export async function GET(request: Request) {
  try {
    await requireAdminPermission("seo_management", request);
    const [settings, pages] = await Promise.all([getSEOSettings(), listSitePages()]);
    return apiOk({ settings, pages });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await requireAdminPermission("seo_management", request);
    const body: unknown = await request.json();
    const parsed = updateSeoSchema.parse(body);

    if (parsed.sitePage) {
      await upsertSitePage(ctx.user.id, parsed.sitePage);
    }

    const { sitePage: _ignored, ...seoUpdates } = parsed;
    const settings = await updateSEOSettings(ctx.user.id, seoUpdates);
    const pages = await listSitePages();
    return apiOk({ settings, pages });
  } catch (error) {
    return handleApiError(error);
  }
}
