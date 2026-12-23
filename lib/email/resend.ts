import { Resend } from "resend";
import { logger } from "@/lib/logger";

export interface ResendEmailTag {
  name: string;
  value: string;
}

export interface ResendEmailPayload {
  from: string;
  to: string | string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  tags?: ResendEmailTag[];
}

export interface ResendSendOptions {
  idempotencyKey?: string;
}

export interface ResendSendResponse {
  data?: { id?: string } | null;
  error?: { message?: string; name?: string } | null;
}

export interface ResendClientLike {
  emails: {
    send(payload: ResendEmailPayload, options?: ResendSendOptions): Promise<ResendSendResponse>;
  };
}

export type ResendClientFactory = (apiKey: string) => ResendClientLike;

const defaultResendClientFactory: ResendClientFactory = (apiKey) =>
  new Resend(apiKey) as unknown as ResendClientLike;

export function isResendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export function getEmailFrom(): string {
  return process.env.EMAIL_FROM?.trim() || "DockMore <onboarding@resend.dev>";
}

export function getEmailReplyTo(): string | undefined {
  const explicit = process.env.EMAIL_REPLY_TO?.trim();
  if (explicit) return explicit;
  const supportEmail = process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim();
  if (supportEmail && !supportEmail.toLowerCase().endsWith(".example")) {
    return supportEmail;
  }
  return undefined;
}

export function sanitizeEmailTagValue(value: string): string {
  const cleaned = value.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
  return cleaned.length > 0 ? cleaned : "general";
}

export interface SendEmailInput {
  to: string | string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  tags?: ResendEmailTag[];
  idempotencyKey?: string;
  throwOnError?: boolean;
}

export type SendEmailResult =
  | { sent: true; id: string }
  | { sent: false; skipped: boolean; reason?: string; error?: string };

export async function sendEmail(
  input: SendEmailInput,
  clientFactory: ResendClientFactory = defaultResendClientFactory,
): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const recipientCount = Array.isArray(input.to) ? input.to.length : 1;

  if (!apiKey) {
    logger.info("Resend not configured; skipping transactional email delivery", {
      subject: input.subject,
      recipientCount,
    });
    return {
      sent: false,
      skipped: true,
      reason: "RESEND_API_KEY_NOT_CONFIGURED",
    };
  }

  const from = getEmailFrom();
  const replyTo = input.replyTo?.trim() || getEmailReplyTo();
  const sanitizedTags = input.tags
    ?.map((tag) => ({
      name: sanitizeEmailTagValue(tag.name),
      value: sanitizeEmailTagValue(tag.value),
    }))
    .filter((tag) => tag.name.length > 0 && tag.value.length > 0);

  const payload: ResendEmailPayload = {
    from,
    to: input.to,
    subject: input.subject,
    html: input.html,
    text: input.text,
    ...(replyTo ? { replyTo } : {}),
    ...(sanitizedTags && sanitizedTags.length > 0 ? { tags: sanitizedTags } : {}),
  };

  const options: ResendSendOptions | undefined = input.idempotencyKey?.trim()
    ? { idempotencyKey: input.idempotencyKey.trim() }
    : undefined;

  try {
    const client = clientFactory(apiKey);
    const response = await client.emails.send(payload, options);

    if (response.error) {
      const errorMessage = response.error.message?.trim() || "Resend API rejected email delivery";
      logger.error("Resend email delivery failed", {
        subject: input.subject,
        recipientCount,
        errorName: response.error.name,
        message: errorMessage,
      });
      if (input.throwOnError) {
        throw new Error(errorMessage);
      }
      return {
        sent: false,
        skipped: false,
        error: errorMessage,
      };
    }

    const emailId = response.data?.id ?? "";
    logger.info("Transactional email sent via Resend", {
      emailId,
      subject: input.subject,
      recipientCount,
    });
    return {
      sent: true,
      id: emailId,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected Resend delivery error";
    logger.error("Resend email delivery threw an exception", {
      subject: input.subject,
      recipientCount,
      message,
    });
    if (input.throwOnError) {
      throw error;
    }
    return {
      sent: false,
      skipped: false,
      error: message,
    };
  }
}
