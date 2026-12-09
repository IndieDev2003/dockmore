import mongoose from "mongoose";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import { connectDB } from "@/lib/db/mongoose";
import { getQueueHealthSnapshot } from "@/lib/queue/monitoring";
import { BillingWebhookEventModel } from "@/models/billing-webhook-event.model";
import { TransferJobModel } from "@/models/transfer-job.model";

export async function GET(request: Request) {
  try {
    await requireAdminPermission("overview", request);

    const dbStart = Date.now();
    await connectDB();
    const dbLatencyMs = Date.now() - dbStart;

    const [queueSnapshot, failedTransfers, failedWebhooks] = await Promise.all([
      getQueueHealthSnapshot(),
      TransferJobModel.countDocuments({ status: "failed" }),
      BillingWebhookEventModel.countDocuments({ status: "failed" }),
    ]);

    return apiOk({
      database: {
        status: mongoose.connection.readyState === 1 ? "connected" : "degraded",
        latencyMs: dbLatencyMs,
      },
      ...queueSnapshot,
      incidents: {
        failedTransfers,
        failedWebhooks,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
