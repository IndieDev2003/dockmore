export interface EmailTemplate {
  subject: string;
  html: string;
  text: string;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function resolveAppUrl(pathOrUrl?: string): string | undefined {
  const trimmed = pathOrUrl?.trim();
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  const base = (process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000").replace(
    /\/+$/,
    "",
  );
  const normalizedPath = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return `${base}${normalizedPath}`;
}

function wrapEmailLayout(params: { title: string; bodyHtml: string; footerNote?: string }): string {
  const safeTitle = escapeHtml(params.title);
  const footerText = escapeHtml(
    params.footerNote ?? "You received this email because of activity in your DockMore account.",
  );

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#18181b;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e4e4e7;border-radius:12px;overflow:hidden;">
            <tr>
              <td style="padding:20px 28px;border-bottom:1px solid #e4e4e7;background-color:#fafafa;">
                <span style="font-size:16px;font-weight:700;letter-spacing:-0.02em;color:#18181b;">DockMore</span>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <h1 style="margin:0 0 12px 0;font-size:20px;line-height:1.3;font-weight:600;color:#18181b;">${safeTitle}</h1>
                ${params.bodyHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:16px 28px;border-top:1px solid #e4e4e7;background-color:#fafafa;font-size:12px;line-height:1.5;color:#71717a;">
                ${footerText}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function renderActionButton(label: string, url: string): string {
  const safeLabel = escapeHtml(label);
  const safeUrl = escapeHtml(url);
  return `<p style="margin:24px 0;">
    <a href="${safeUrl}" style="display:inline-block;background-color:#18181b;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:10px 20px;border-radius:8px;">${safeLabel}</a>
  </p>
  <p style="margin:0;font-size:12px;line-height:1.5;color:#71717a;word-break:break-all;">
    If the button doesn&apos;t work, copy and paste this link into your browser:<br />
    <a href="${safeUrl}" style="color:#52525b;">${safeUrl}</a>
  </p>`;
}

export function buildResetPasswordTemplate(params: {
  name?: string | null;
  url: string;
}): EmailTemplate {
  const greeting = params.name?.trim() ? `Hi ${escapeHtml(params.name.trim())},` : "Hi,";
  const plainGreeting = params.name?.trim() ? `Hi ${params.name.trim()},` : "Hi,";
  const subject = "Reset your DockMore password";

  return {
    subject,
    html: wrapEmailLayout({
      title: subject,
      bodyHtml: `<p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#3f3f46;">${greeting}</p>
<p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#3f3f46;">We received a request to reset the password for your DockMore account. Click the button below to choose a new password.</p>
${renderActionButton("Reset password", params.url)}
<p style="margin:20px 0 0 0;font-size:13px;line-height:1.5;color:#71717a;">If you didn&apos;t request a password reset, you can safely ignore this email.</p>`,
    }),
    text: `${plainGreeting}\n\nWe received a request to reset the password for your DockMore account.\n\nReset your password: ${params.url}\n\nIf you didn't request this, you can safely ignore this email.`,
  };
}

export function buildVerifyEmailTemplate(params: {
  name?: string | null;
  url: string;
}): EmailTemplate {
  const greeting = params.name?.trim() ? `Hi ${escapeHtml(params.name.trim())},` : "Hi,";
  const plainGreeting = params.name?.trim() ? `Hi ${params.name.trim()},` : "Hi,";
  const subject = "Verify your DockMore email address";

  return {
    subject,
    html: wrapEmailLayout({
      title: subject,
      bodyHtml: `<p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#3f3f46;">${greeting}</p>
<p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#3f3f46;">Welcome to DockMore! Please confirm your email address to complete your account setup.</p>
${renderActionButton("Verify email", params.url)}
<p style="margin:20px 0 0 0;font-size:13px;line-height:1.5;color:#71717a;">If you didn&apos;t create a DockMore account, you can safely ignore this email.</p>`,
    }),
    text: `${plainGreeting}\n\nWelcome to DockMore! Please confirm your email address by visiting:\n\n${params.url}\n\nIf you didn't create a DockMore account, you can safely ignore this email.`,
  };
}

export function buildNotificationEmailTemplate(params: {
  title: string;
  message: string;
  actionUrl?: string;
  severity?: "info" | "success" | "warning" | "error";
}): EmailTemplate {
  const safeMessage = escapeHtml(params.message);
  const badgeColors: Record<string, { bg: string; fg: string }> = {
    info: { bg: "#eff6ff", fg: "#1d4ed8" },
    success: { bg: "#ecfdf5", fg: "#047857" },
    warning: { bg: "#fffbeb", fg: "#b45309" },
    error: { bg: "#fef2f2", fg: "#b91c1c" },
  };
  const severity = params.severity ?? "info";
  const colors = badgeColors[severity] ?? badgeColors.info;

  const actionHtml = params.actionUrl
    ? renderActionButton("Open in DockMore", params.actionUrl)
    : "";
  const actionText = params.actionUrl ? `\n\nOpen in DockMore: ${params.actionUrl}` : "";

  return {
    subject: params.title,
    html: wrapEmailLayout({
      title: params.title,
      bodyHtml: `<p style="margin:0 0 16px 0;">
  <span style="display:inline-block;padding:2px 8px;border-radius:9999px;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;background-color:${colors.bg};color:${colors.fg};">${escapeHtml(severity)}</span>
</p>
<p style="margin:0;font-size:14px;line-height:1.6;color:#3f3f46;">${safeMessage}</p>
${actionHtml}`,
    }),
    text: `${params.title}\n\n${params.message}${actionText}`,
  };
}

export function buildContactConfirmationTemplate(params: {
  name: string;
  subject: string;
  submissionId: string;
}): EmailTemplate {
  const subject = `We received your message: ${params.subject}`;

  return {
    subject,
    html: wrapEmailLayout({
      title: "Thanks for reaching out",
      bodyHtml: `<p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#3f3f46;">Hi ${escapeHtml(params.name)},</p>
<p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#3f3f46;">We received your message regarding <strong>${escapeHtml(params.subject)}</strong>. Our team will get back to you as soon as possible.</p>
<p style="margin:16px 0 0 0;font-size:12px;color:#71717a;">Reference ID: <code>${escapeHtml(params.submissionId)}</code></p>`,
      footerNote: "This is an automated confirmation from DockMore Support.",
    }),
    text: `Hi ${params.name},\n\nWe received your message regarding "${params.subject}". Our team will get back to you as soon as possible.\n\nReference ID: ${params.submissionId}`,
  };
}

export function buildContactAdminAlertTemplate(params: {
  name: string;
  email: string;
  subject: string;
  category: string;
  message: string;
  submissionId: string;
}): EmailTemplate {
  const subject = `[DockMore Contact] ${params.subject}`;

  return {
    subject,
    html: wrapEmailLayout({
      title: "New contact form submission",
      bodyHtml: `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:16px;font-size:13px;line-height:1.5;color:#3f3f46;">
  <tr><td style="padding:4px 0;font-weight:600;width:110px;">From:</td><td style="padding:4px 0;">${escapeHtml(params.name)} &lt;${escapeHtml(params.email)}&gt;</td></tr>
  <tr><td style="padding:4px 0;font-weight:600;">Category:</td><td style="padding:4px 0;">${escapeHtml(params.category)}</td></tr>
  <tr><td style="padding:4px 0;font-weight:600;">Subject:</td><td style="padding:4px 0;">${escapeHtml(params.subject)}</td></tr>
  <tr><td style="padding:4px 0;font-weight:600;">Ref ID:</td><td style="padding:4px 0;"><code>${escapeHtml(params.submissionId)}</code></td></tr>
</table>
<div style="padding:14px 16px;border-radius:8px;background-color:#f4f4f5;font-size:14px;line-height:1.6;color:#18181b;white-space:pre-wrap;">${escapeHtml(params.message)}</div>`,
      footerNote: "Internal alert generated from DockMore public contact form.",
    }),
    text: `New contact form submission\n\nFrom: ${params.name} <${params.email}>\nCategory: ${params.category}\nSubject: ${params.subject}\nReference ID: ${params.submissionId}\n\n${params.message}`,
  };
}
