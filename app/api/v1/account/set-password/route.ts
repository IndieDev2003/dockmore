import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { getAuth } from "@/lib/auth/auth";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { AuthenticationError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { createNotification } from "@/modules/notifications/notification.service";

const setPasswordSchema = z.object({
  newPassword: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be at most 128 characters"),
});

export async function POST(request: Request) {
  try {
    const ctx = await requireTenantContext(request);

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw new ValidationError("Invalid JSON request body");
    }

    const parsed = setPasswordSchema.parse(rawBody);
    const auth = await getAuth();

    try {
      await auth.api.setPassword({
        body: { newPassword: parsed.newPassword },
        headers: request.headers,
      });
    } catch (error) {
      const apiErr = error as {
        statusCode?: number;
        status?: number;
        body?: { code?: string; message?: string };
        message?: string;
      };
      const code = apiErr.body?.code;
      const status = apiErr.statusCode ?? apiErr.status;
      const message = apiErr.body?.message ?? apiErr.message ?? "Could not set password";

      if (status === 401 || code === "UNAUTHORIZED" || code === "SESSION_EXPIRED") {
        throw new AuthenticationError(
          "Your session is not fresh enough for this action. Please sign out and sign in again.",
          code ?? "SESSION_EXPIRED",
        );
      }

      if (
        status === 400 ||
        code === "PASSWORD_ALREADY_SET" ||
        code === "PASSWORD_TOO_SHORT" ||
        code === "PASSWORD_TOO_LONG"
      ) {
        throw new ValidationError(message, undefined, code ?? "VALIDATION_ERROR");
      }

      throw error;
    }

    await createNotification({
      ownerId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      type: "security_password_set",
      title: "Account password set",
      message: "You added an email & password sign-in credential to your DockMore account.",
      severity: "info",
      actionUrl: "/settings?tab=security",
    }).catch((err) => {
      logger.warn("Failed to create set-password notification", {
        userId: ctx.user.id,
        error: err,
      });
    });

    return apiOk({ status: true });
  } catch (error) {
    return handleApiError(error);
  }
}
