import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import type { SupportTicketCategory, SupportTicketStatus } from "@/models/support-ticket.model";
import { listAdminTickets } from "@/modules/support/support.service";

export async function GET(request: Request) {
  try {
    await requireAdminPermission("support_tickets", request);
    const { searchParams } = new URL(request.url);
    const status = (searchParams.get("status") as SupportTicketStatus | null) || undefined;
    const category = (searchParams.get("category") as SupportTicketCategory | null) || undefined;
    const search = searchParams.get("search") || undefined;

    const tickets = await listAdminTickets({ status, category, search });
    return apiOk({ tickets });
  } catch (error) {
    return handleApiError(error);
  }
}
