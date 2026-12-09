import { logger } from "@/lib/logger";

export type MonitoringLevel = "info" | "warn" | "error";

function forwardToWebhook(payload: Record<string, unknown>): void {
  const webhookUrl = process.env.ERROR_REPORTING_WEBHOOK_URL?.trim();
  if (!webhookUrl) return;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    void fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })
      .catch(() => undefined)
      .finally(() => clearTimeout(timer));
  } catch {
    // Error reporting must never throw or disrupt primary request/worker flows
  }
}

export function captureException(error: unknown, context?: Record<string, unknown>): void {
  const redactedContext = context ? (logger.redact(context) as Record<string, unknown>) : undefined;
  const serializedError = logger.redact(error) as Record<string, unknown>;

  logger.error("Captured exception", {
    error: serializedError,
    ...(redactedContext ? { context: redactedContext } : {}),
  });

  forwardToWebhook({
    service: "dockmore",
    timestamp: new Date().toISOString(),
    level: "error",
    error: serializedError,
    context: redactedContext,
  });
}

export function captureMessage(
  message: string,
  level: MonitoringLevel = "info",
  context?: Record<string, unknown>,
): void {
  const redactedContext = context ? (logger.redact(context) as Record<string, unknown>) : undefined;

  logger[level](message, redactedContext);

  if (level === "error") {
    forwardToWebhook({
      service: "dockmore",
      timestamp: new Date().toISOString(),
      level,
      message,
      context: redactedContext,
    });
  }
}
