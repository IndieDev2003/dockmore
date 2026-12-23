import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getEmailFrom,
  getEmailReplyTo,
  isResendConfigured,
  type ResendClientLike,
  sendEmail,
} from "@/lib/email/resend";
import {
  buildContactAdminAlertTemplate,
  buildContactConfirmationTemplate,
  buildNotificationEmailTemplate,
  buildResetPasswordTemplate,
  buildVerifyEmailTemplate,
  escapeHtml,
} from "@/lib/email/templates";

describe("Resend Email Service & Templates", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;
    delete process.env.EMAIL_REPLY_TO;
    process.env.NEXT_PUBLIC_APP_URL = "https://dockmore.app";
    process.env.NEXT_PUBLIC_SUPPORT_EMAIL = "support@dockmore.example";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("reports configuration status and resolves sender/reply-to defaults", () => {
    expect(isResendConfigured()).toBe(false);
    expect(getEmailFrom()).toBe("DockMore <onboarding@resend.dev>");
    expect(getEmailReplyTo()).toBeUndefined(); // skips .example placeholder

    process.env.RESEND_API_KEY = "re_test_123456";
    process.env.EMAIL_FROM = "DockMore <noreply@dockmore.app>";
    process.env.EMAIL_REPLY_TO = "help@dockmore.app";

    expect(isResendConfigured()).toBe(true);
    expect(getEmailFrom()).toBe("DockMore <noreply@dockmore.app>");
    expect(getEmailReplyTo()).toBe("help@dockmore.app");
  });

  it("skips delivery gracefully when RESEND_API_KEY is unset", async () => {
    const mockSend = vi.fn();
    const result = await sendEmail(
      {
        to: "user@example.com",
        subject: "Test",
        html: "<p>Hi</p>",
        text: "Hi",
      },
      () => ({ emails: { send: mockSend } }),
    );

    expect(result).toEqual({
      sent: false,
      skipped: true,
      reason: "RESEND_API_KEY_NOT_CONFIGURED",
    });
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("sends email via Resend client with replyTo, sanitized tags, and idempotencyKey", async () => {
    process.env.RESEND_API_KEY = "re_test_secret_key";
    process.env.EMAIL_FROM = "DockMore <noreply@dockmore.app>";
    process.env.EMAIL_REPLY_TO = "support@dockmore.app";

    const sendMock = vi.fn(async () => ({
      data: { id: "email_123" },
      error: null,
    }));
    const clientFactory = vi.fn((): ResendClientLike => ({ emails: { send: sendMock } }));

    const result = await sendEmail(
      {
        to: "ada@example.com",
        subject: "Welcome to DockMore",
        html: "<p>Welcome</p>",
        text: "Welcome",
        tags: [{ name: "type", value: "billing/activated!" }],
        idempotencyKey: "notification-1",
      },
      clientFactory,
    );

    expect(clientFactory).toHaveBeenCalledWith("re_test_secret_key");
    expect(sendMock).toHaveBeenCalledWith(
      {
        from: "DockMore <noreply@dockmore.app>",
        to: "ada@example.com",
        subject: "Welcome to DockMore",
        html: "<p>Welcome</p>",
        text: "Welcome",
        replyTo: "support@dockmore.app",
        tags: [{ name: "type", value: "billing_activated_" }],
      },
      { idempotencyKey: "notification-1" },
    );
    expect(result).toEqual({ sent: true, id: "email_123" });
  });

  it("handles Resend API errors safely without leaking API keys", async () => {
    process.env.RESEND_API_KEY = "re_super_secret_do_not_leak";

    const errorClient: ResendClientLike = {
      emails: {
        send: vi.fn(async () => ({
          data: null,
          error: { name: "validation_error", message: "Domain not verified" },
        })),
      },
    };

    const soft = await sendEmail(
      {
        to: "ada@example.com",
        subject: "Notice",
        html: "<p>Notice</p>",
        text: "Notice",
      },
      () => errorClient,
    );
    expect(soft).toEqual({
      sent: false,
      skipped: false,
      error: "Domain not verified",
    });
    expect(JSON.stringify(soft)).not.toContain("re_super_secret_do_not_leak");

    await expect(
      sendEmail(
        {
          to: "ada@example.com",
          subject: "Notice",
          html: "<p>Notice</p>",
          text: "Notice",
          throwOnError: true,
        },
        () => errorClient,
      ),
    ).rejects.toThrow(/Domain not verified/);
  });

  it("escapes user-controlled HTML in all email templates", () => {
    const xss = '<script>alert("xss")</script>';
    expect(escapeHtml(xss)).toBe("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");

    const reset = buildResetPasswordTemplate({
      name: xss,
      url: "https://dockmore.app/reset-password?token=abc&x=1",
    });
    expect(reset.html).not.toContain("<script>");
    expect(reset.html).toContain("&lt;script&gt;");

    const verify = buildVerifyEmailTemplate({
      name: xss,
      url: "https://dockmore.app/verify-email?token=abc",
    });
    expect(verify.html).not.toContain("<script>");

    const notification = buildNotificationEmailTemplate({
      title: `Alert ${xss}`,
      message: `Body ${xss}`,
      actionUrl: "https://dockmore.app/billing",
      severity: "warning",
    });
    expect(notification.html).not.toContain("<script>");

    const confirm = buildContactConfirmationTemplate({
      name: xss,
      subject: xss,
      submissionId: "sub_1",
    });
    expect(confirm.html).not.toContain("<script>");

    const adminAlert = buildContactAdminAlertTemplate({
      name: xss,
      email: "user@example.com",
      subject: xss,
      category: xss,
      message: xss,
      submissionId: "sub_1",
    });
    expect(adminAlert.html).not.toContain("<script>");
  });
});
