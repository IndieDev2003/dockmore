import crypto from "node:crypto";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { connectDB } from "@/lib/db/mongoose";
import { AuthenticationError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { enqueueSyncJob } from "@/lib/queue/queues";
import { WebhookSubscriptionModel } from "@/models/webhook-subscription.model";

export async function POST(
  request: Request,
  context: { params: Promise<{ provider: string }> },
) {
  try {
    const { provider } = await context.params;
    const expectedSecret = process.env.STORAGE_WEBHOOK_SECRET?.trim();
    if (expectedSecret) {
      const provided = request.headers.get("x-dockmore-webhook-secret")?.trim() ?? "";
      const a = Buffer.from(provided, "utf8");
      const b = Buffer.from(expectedSecret, "utf8");
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        throw new AuthenticationError("Invalid storage webhook signature", "INVALID_WEBHOOK");
      }
    }

    if (provider !== "google_drive" && provider !== "s3") {
      throw new ValidationError(`Unsupported storage webhook provider "${provider}"`);
    }

    await connectDB();

    if (provider === "google_drive") {
      const channelId = request.headers.get("x-goog-channel-id")?.trim();
      const resourceState = request.headers.get("x-goog-resource-state")?.trim();
      if (!channelId) {
        throw new ValidationError("Missing x-goog-channel-id header");
      }

      const sub = await WebhookSubscriptionModel.findOne({
        channelId,
        provider: "google_drive",
        status: "active",
      }).lean();

      if (!sub) {
        logger.warn("Received Google Drive webhook for unknown channel", { channelId });
        return apiOk({ accepted: true, matched: false });
      }

      if (resourceState !== "sync") {
        await enqueueSyncJob({
          ownerId: sub.userId,
          workspaceId: sub.workspaceId.toString(),
          connectionId: sub.connectionId.toString(),
          mode: "event",
          idempotencyKey: `webhook:${channelId}:${Date.now()}`,
          createdAt: new Date().toISOString(),
        });
      }

      return apiOk({ accepted: true, matched: true });
    }

    return apiOk({ accepted: true, provider });
  } catch (error) {
    return handleApiError(error);
  }
}
