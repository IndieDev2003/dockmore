import { z } from "zod";
import { isPlanCode } from "@/config/plans";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import { ValidationError } from "@/lib/errors";
import { updateAdminPlan } from "@/modules/admin/admin.service";

const updatePlanSchema = z.object({
  name: z.string().trim().min(1).max(64).optional(),
  description: z.string().trim().min(1).max(300).optional(),
  active: z.boolean().optional(),
  monthlyPrice: z.number().min(0).optional(),
  yearlyPrice: z.number().min(0).optional(),
  currency: z.string().trim().min(3).max(3).optional(),
  limits: z
    .object({
      maxConnections: z.number().int().min(1).optional(),
      maxActiveTransfers: z.number().int().min(1).optional(),
      monthlyTransferJobs: z.number().int().min(0).optional(),
      monthlyTransferBytes: z.number().int().min(0).optional(),
      maxFileOperations: z.number().int().min(0).optional(),
      monthlySyncExecutions: z.number().int().min(0).optional(),
      monthlyIndexingOperations: z.number().int().min(0).optional(),
      searchEnabled: z.boolean().optional(),
      advancedSearchEnabled: z.boolean().optional(),
      scheduledSyncEnabled: z.boolean().optional(),
      metadataSyncEnabled: z.boolean().optional(),
      maxSyncFrequencyMinutes: z.number().int().min(1).optional(),
      activityRetentionDays: z.number().int().min(1).optional(),
    })
    .optional(),
  features: z
    .object({
      unifiedExplorer: z.boolean().optional(),
      upload: z.boolean().optional(),
      download: z.boolean().optional(),
      crossProviderTransfer: z.boolean().optional(),
      advancedFilters: z.boolean().optional(),
      favorites: z.boolean().optional(),
      recentFiles: z.boolean().optional(),
      automation: z.boolean().optional(),
      priorityQueue: z.boolean().optional(),
    })
    .optional(),
});

export async function PATCH(request: Request, context: { params: Promise<{ code: string }> }) {
  try {
    const ctx = await requireAdminPermission("plan_management", request);
    const { code } = await context.params;
    if (!isPlanCode(code)) {
      throw new ValidationError(`Invalid plan code "${code}"`);
    }
    const body: unknown = await request.json();
    const parsed = updatePlanSchema.parse(body);

    const plan = await updateAdminPlan({
      adminUserId: ctx.user.id,
      code,
      updates: parsed as Parameters<typeof updateAdminPlan>[0]["updates"],
    });
    return apiOk({ plan });
  } catch (error) {
    return handleApiError(error);
  }
}
