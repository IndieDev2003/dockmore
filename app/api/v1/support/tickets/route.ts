import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { enforceApiRateLimit } from "@/lib/security/rate-limit";
import { createSupportTicket, listWorkspaceTickets } from "@/modules/support/support.service";

const createTicketSchema = z.object({
  category: z.enum([
    "account_login",
    "billing_payments",
    "storage_connections",
    "upload_download",
    "file_transfers",
    "synchronization",
    "bug_report",
    "feature_request",
    "other",
  ]),
  subject: z.string().trim().min(3).max(200),
  description: z.string().trim().min(10).max(10000),
  attachments: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(180),
        mimeType: z.string().trim().min(1).max(120),
        size: z
          .number()
          .int()
          .min(0)
          .max(10 * 1024 * 1024),
      }),
    )
    .max(5)
    .optional(),
});

export async function GET(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    const tickets = await listWorkspaceTickets(ctx.workspaceId);
    return apiOk({ tickets });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "support-ticket-create", ctx.user.id, {
      limit: 15,
      windowSeconds: 300,
    });
    const body: unknown = await request.json();
    const parsed = createTicketSchema.parse(body);

    const ticket = await createSupportTicket({
      userId: ctx.user.id,
      userName: ctx.user.name,
      userEmail: ctx.user.email,
      workspaceId: ctx.workspaceId,
      category: parsed.category,
      subject: parsed.subject,
      description: parsed.description,
      attachments: parsed.attachments,
    });

    return apiOk({ ticket }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
