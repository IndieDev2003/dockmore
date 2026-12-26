import { listDefaultPlans } from "@/config/plans";
import {
  COMPARISON_PAGES,
  DEFAULT_FAQS,
  DEFAULT_HELP_ARTICLES,
  DOCKMORE_VERIFIED_FACTS,
  FEATURE_PAGES,
  PROVIDER_PAGES,
  SITE_CONFIG,
} from "@/config/site";
import { DOCKMORE_OAUTH_SCOPES } from "@/lib/agent/openapi";

function parseMediaRange(part: string): { type: string; q: number } | null {
  const trimmed = part.trim().toLowerCase();
  if (!trimmed) return null;
  const segments = trimmed.split(";").map((s) => s.trim());
  const type = segments[0];
  if (!type) return null;

  let q = 1;
  for (let i = 1; i < segments.length; i++) {
    const param = segments[i];
    if (param.startsWith("q=")) {
      const parsed = Number.parseFloat(param.slice(2));
      if (Number.isFinite(parsed)) {
        q = Math.max(0, Math.min(1, parsed));
      }
      break;
    }
  }
  return { type, q };
}

export function prefersMarkdown(acceptHeader: string | null): boolean {
  if (!acceptHeader) return false;
  let markdownQ: number | null = null;
  let htmlQ: number | null = null;

  for (const part of acceptHeader.split(",")) {
    const parsed = parseMediaRange(part);
    if (!parsed) continue;
    if (parsed.type === "text/markdown") {
      markdownQ = markdownQ === null ? parsed.q : Math.max(markdownQ, parsed.q);
    } else if (parsed.type === "text/html") {
      htmlQ = htmlQ === null ? parsed.q : Math.max(htmlQ, parsed.q);
    }
  }

  if (markdownQ === null || markdownQ <= 0) {
    return false;
  }
  if (htmlQ === null) {
    return true;
  }
  return markdownQ >= htmlQ;
}

function normalizePath(pathname: string): string {
  const withoutQuery = pathname.split("?")[0] ?? "/";
  const withLeading = withoutQuery.startsWith("/") ? withoutQuery : `/${withoutQuery}`;
  if (withLeading === "/") return "/";
  return withLeading.replace(/\/+$/, "") || "/";
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<\/(h[1-6]|p|li|ol|ul|div)>/gi, "\n")
    .replace(/<h2[^>]*>/gi, "\n## ")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function buildLlmsTxt(baseUrl: string): string {
  const base = baseUrl.replace(/\/+$/, "");
  const plans = listDefaultPlans();

  return [
    `# ${SITE_CONFIG.brandName}`,
    "",
    `> ${SITE_CONFIG.defaultDescription}`,
    "",
    "## When to Use DockMore",
    "",
    "Use DockMore when a user or workflow needs to:",
    "- Connect and manage multiple existing cloud storage accounts (Cloudflare R2, Amazon S3, Backblaze B2, Wasabi, DigitalOcean Spaces, Custom S3-compatible HTTPS endpoints, Google Drive, Dropbox, Microsoft OneDrive, and Box) in one workspace.",
    "- Run verified cross-provider copy or move transfers via background BullMQ workers (copies, verifies destination metadata, and only then deletes the source on move).",
    "- Search indexed file metadata (names, MIME types, sizes, providers, modified dates) across connected clouds from one API or dashboard.",
    "- Provision Cloudflare R2 buckets and inspect live R2 object/byte usage metrics using Cloudflare R2 Control Plane OAuth.",
    "",
    "## When Not to Use DockMore",
    "",
    "- Do not use DockMore to purchase or host cloud storage capacity (Bring Your Own Storage only; customers pay providers directly).",
    "- Do not use DockMore for offline desktop file sync or full-text indexing of private file contents.",
    "- Do not use DockMore to bypass provider IAM, CORS, or egress billing policies.",
    "",
    "## Machine-Readable Discovery",
    "",
    `- [OpenAPI 3.1 Specification](${base}/openapi.json): Typed REST API contract with operationIds, parameters, security schemes, and error schemas.`,
    `- [RFC 9727 API Catalog](${base}/.well-known/api-catalog): Linkset index for DockMore API resources.`,
    `- [OAuth Authorization Server Metadata (RFC 8414)](${base}/.well-known/oauth-authorization-server): OAuth endpoints, PKCE S256, and declared scopes.`,
    `- [OAuth Protected Resource Metadata (RFC 9728)](${base}/.well-known/oauth-protected-resource): Protected resource metadata and scopes_supported.`,
    `- [Full Markdown Reference](${base}/llms-full.txt): Expanded docs, integrations, comparisons, and FAQs.`,
    `- [API & Documentation](${base}/docs): Authentication, provider guides, curl examples, and FAQ.`,
    `- [Sitemap](${base}/sitemap.xml): Complete public route index.`,
    "",
    "## Quick Start for AI Agents",
    "",
    `- Register free at ${base}/register (no credit card or sales call required).`,
    `- Check service health (public): \`GET ${base}/api/v1/health\``,
    `- List active plans & quotas (public): \`GET ${base}/api/v1/billing/plans\``,
    `- List enabled OAuth login providers (public): \`GET ${base}/api/v1/auth/providers\``,
    `- Authenticated workspace endpoints (session cookie or OAuth 2.0 + PKCE): \`GET /api/v1/connections\`, \`GET /api/v1/files\`, \`GET /api/v1/search?q=...\`, \`POST /api/v1/transfers\`, \`GET /api/v1/usage\`, \`GET /api/v1/cloudflare/buckets\`.`,
    "- All marketing/docs pages support Markdown content negotiation via `Accept: text/markdown`.",
    "",
    "## Plans (Free Self-Serve Onboarding)",
    "",
    ...plans.map(
      (p) =>
        `- **${p.name}**: $${p.monthlyPrice}/mo ($${p.yearlyPrice}/yr) — up to ${p.limits.maxConnections} connections, ${p.limits.monthlyTransferJobs.toLocaleString()} transfer jobs/mo, ${p.limits.maxFileOperations.toLocaleString()} file ops/mo.`,
    ),
    "",
    "## Key Pages",
    "",
    `- [Home](${base}/)`,
    `- [Features](${base}/features)`,
    `- [Integrations](${base}/integrations)`,
    `- [Providers](${base}/providers)`,
    `- [Pricing](${base}/pricing)`,
    `- [Comparisons](${base}/compare)`,
    `- [Help Center](${base}/help)`,
    `- [FAQ](${base}/faq)`,
    `- [Status](${base}/status)`,
    `- [Support](${base}/support)`,
    "",
  ].join("\n");
}

export function buildLlmsFullTxt(baseUrl: string): string {
  const base = baseUrl.replace(/\/+$/, "");
  const sections: string[] = [
    buildLlmsTxt(base),
    "## Verified Platform Facts",
    "",
    ...DOCKMORE_VERIFIED_FACTS.map((fact) => `- ${fact}`),
    "",
    "## Declared OAuth Scopes",
    "",
    ...Object.entries(DOCKMORE_OAUTH_SCOPES).map(([scope, desc]) => `- \`${scope}\`: ${desc}`),
    "",
    "## Features",
    "",
    ...FEATURE_PAGES.flatMap((f) => [
      `### ${f.title} (${base}/features/${f.slug})`,
      f.description,
      ...f.capabilities.map((c) => `- ${c}`),
      "",
    ]),
    "## Supported Integrations",
    "",
    ...PROVIDER_PAGES.flatMap((p) => [
      `### ${p.name} (${base}/integrations/${p.slug})`,
      p.description,
      ...p.supports.map((s) => `- ${s}`),
      "",
    ]),
    "## Frequently Asked Questions",
    "",
    ...DEFAULT_FAQS.flatMap((faq) => [`### ${faq.question}`, faq.answer, ""]),
  ];

  return sections.join("\n");
}

function buildHomeMarkdown(base: string): string {
  const plans = listDefaultPlans();
  return [
    `# ${SITE_CONFIG.defaultTitle}`,
    "",
    SITE_CONFIG.defaultDescription,
    "",
    "## Verified Facts",
    "",
    ...DOCKMORE_VERIFIED_FACTS.map((fact) => `- ${fact}`),
    "",
    "## Plans",
    "",
    "| Plan | Monthly | Yearly | Connections | Transfer Jobs/mo | File Ops/mo |",
    "| --- | --- | --- | --- | --- | --- |",
    ...plans.map(
      (p) =>
        `| ${p.name} | $${p.monthlyPrice} | $${p.yearlyPrice} | ${p.limits.maxConnections} | ${p.limits.monthlyTransferJobs.toLocaleString()} | ${p.limits.maxFileOperations.toLocaleString()} |`,
    ),
    "",
    "## Core Links",
    "",
    `- [API & Documentation](${base}/docs)`,
    `- [OpenAPI 3.1 Spec](${base}/openapi.json)`,
    `- [llms.txt](${base}/llms.txt)`,
    `- [Pricing](${base}/pricing)`,
    `- [Features](${base}/features)`,
    `- [Integrations](${base}/integrations)`,
    `- [Support](${base}/support)`,
    `- [Sign up Free](${base}/register)`,
    "",
  ].join("\n");
}

function buildDocsMarkdown(base: string): string {
  return [
    "# DockMore API & Documentation",
    "",
    "Connect, browse, search, organize, and transfer files across your own cloud storage providers with AES-256-GCM server-side credential encryption.",
    "",
    "## Machine-Readable Discovery",
    "",
    `- [OpenAPI 3.1 Specification](${base}/openapi.json)`,
    `- [RFC 9727 API Catalog](${base}/.well-known/api-catalog)`,
    `- [OAuth Authorization Server Metadata](${base}/.well-known/oauth-authorization-server)`,
    `- [OAuth Protected Resource Metadata](${base}/.well-known/oauth-protected-resource)`,
    `- [llms.txt](${base}/llms.txt)`,
    `- [llms-full.txt](${base}/llms-full.txt)`,
    "",
    "## Public REST Endpoints (No Auth Required)",
    "",
    `- \`GET ${base}/api/v1/health\` — Service health, MongoDB & Redis status.`,
    `- \`GET ${base}/api/v1/billing/plans\` — Active Free, Pro, and Power plan limits.`,
    `- \`GET ${base}/api/v1/auth/providers\` — Enabled social OAuth providers.`,
    "",
    "## Scoped Permissions (OAuth 2.0 + PKCE)",
    "",
    ...Object.entries(DOCKMORE_OAUTH_SCOPES).map(([scope, desc]) => `- \`${scope}\`: ${desc}`),
    "",
    "## Example Requests",
    "",
    "```bash",
    `curl -s ${base}/api/v1/health`,
    `curl -s ${base}/api/v1/billing/plans`,
    `curl -s -H "Accept: text/markdown" ${base}/`,
    "```",
    "",
    "## Frequently Asked Questions",
    "",
    ...DEFAULT_FAQS.flatMap((faq) => [`### ${faq.question}`, faq.answer, ""]),
  ].join("\n");
}

function buildPricingMarkdown(base: string): string {
  const plans = listDefaultPlans();
  return [
    "# DockMore Pricing & Quotas",
    "",
    "DockMore is a Bring Your Own Storage (BYOS) SaaS platform. You pay your storage providers directly for storage capacity and egress; DockMore bills only for platform management, transfers, and background sync.",
    "",
    ...plans.flatMap((p) => [
      `## ${p.name} — $${p.monthlyPrice}/mo ($${p.yearlyPrice}/yr)`,
      p.description,
      `- Max connections: ${p.limits.maxConnections}`,
      `- Active transfers: ${p.limits.maxActiveTransfers}`,
      `- Monthly transfer jobs: ${p.limits.monthlyTransferJobs.toLocaleString()}`,
      `- Monthly file operations: ${p.limits.maxFileOperations.toLocaleString()}`,
      `- Monthly sync executions: ${p.limits.monthlySyncExecutions.toLocaleString()}`,
      `- Advanced search: ${p.limits.advancedSearchEnabled ? "Yes" : "No"}`,
      `- Scheduled sync: ${p.limits.scheduledSyncEnabled ? "Yes" : "No"}`,
      "",
    ]),
    `Start free (no credit card required): ${base}/register`,
    `JSON endpoint: ${base}/api/v1/billing/plans`,
    "",
  ].join("\n");
}

function buildNotFoundMarkdown(pathname: string, base: string): string {
  return [
    "# 404 Not Found",
    "",
    `The requested path \`${pathname}\` does not exist on ${SITE_CONFIG.brandName}.`,
    "",
    "## Helpful Resources",
    "",
    `- [API & Documentation](${base}/docs)`,
    `- [Agent Summary (llms.txt)](${base}/llms.txt)`,
    `- [OpenAPI 3.1 Specification](${base}/openapi.json)`,
    `- [Sitemap](${base}/sitemap.xml)`,
    `- [Homepage](${base}/)`,
    "",
  ].join("\n");
}

export function renderMarkdownForPath(
  pathname: string,
  baseUrl: string,
): { status: 200 | 404; markdown: string } {
  const base = baseUrl.replace(/\/+$/, "");
  const path = normalizePath(pathname);

  if (path === "/") {
    return { status: 200, markdown: buildHomeMarkdown(base) };
  }
  if (path === "/docs") {
    return { status: 200, markdown: buildDocsMarkdown(base) };
  }
  if (path === "/pricing") {
    return { status: 200, markdown: buildPricingMarkdown(base) };
  }
  if (path === "/features") {
    return {
      status: 200,
      markdown: [
        "# DockMore Features",
        "",
        ...FEATURE_PAGES.map((f) => `- [${f.title}](${base}/features/${f.slug}): ${f.description}`),
        "",
      ].join("\n"),
    };
  }
  if (path.startsWith("/features/")) {
    const slug = path.slice("/features/".length);
    const feat = FEATURE_PAGES.find((f) => f.slug === slug);
    if (feat) {
      return {
        status: 200,
        markdown: [
          `# ${feat.title}`,
          "",
          feat.summary,
          "",
          "## Capabilities",
          ...feat.capabilities.map((c) => `- ${c}`),
          "",
          "## Limitations",
          ...feat.limitations.map((l) => `- ${l}`),
          "",
        ].join("\n"),
      };
    }
  }
  if (path === "/integrations" || path === "/providers") {
    return {
      status: 200,
      markdown: [
        "# DockMore Supported Storage Providers",
        "",
        ...PROVIDER_PAGES.map(
          (p) => `- [${p.name}](${base}/integrations/${p.slug}) (${p.badge}): ${p.description}`,
        ),
        "",
      ].join("\n"),
    };
  }
  if (path.startsWith("/integrations/")) {
    const slug = path.slice("/integrations/".length);
    const provider = PROVIDER_PAGES.find((p) => p.slug === slug);
    if (provider) {
      return {
        status: 200,
        markdown: [
          `# ${provider.name} Integration`,
          "",
          provider.description,
          "",
          "## Supported",
          ...provider.supports.map((s) => `- ${s}`),
          "",
          "## Connection Steps",
          ...provider.connectionSteps.map((s, idx) => `${idx + 1}. ${s}`),
          "",
          "## Limitations",
          ...provider.limitations.map((l) => `- ${l}`),
          "",
        ].join("\n"),
      };
    }
  }
  if (path === "/compare") {
    return {
      status: 200,
      markdown: [
        "# DockMore Comparisons",
        "",
        ...COMPARISON_PAGES.map(
          (c) => `- [${c.title}](${base}/compare/${c.slug}): ${c.description}`,
        ),
        "",
      ].join("\n"),
    };
  }
  if (path.startsWith("/compare/")) {
    const slug = path.slice("/compare/".length);
    const comp = COMPARISON_PAGES.find((c) => c.slug === slug);
    if (comp) {
      return {
        status: 200,
        markdown: [
          `# ${comp.title}`,
          "",
          comp.summary,
          "",
          `| Dimension | ${comp.leftLabel} | ${comp.rightLabel} |`,
          "| --- | --- | --- |",
          ...comp.rows.map((r) => `| ${r.dimension} | ${r.left} | ${r.right} |`),
          "",
        ].join("\n"),
      };
    }
  }
  if (path === "/help" || path === "/help/articles") {
    return {
      status: 200,
      markdown: [
        "# DockMore Help Center",
        "",
        ...DEFAULT_HELP_ARTICLES.map(
          (a) => `- [${a.title}](${base}/help/articles/${a.slug}): ${a.excerpt}`,
        ),
        "",
      ].join("\n"),
    };
  }
  if (path.startsWith("/help/articles/")) {
    const slug = path.slice("/help/articles/".length);
    const article = DEFAULT_HELP_ARTICLES.find((a) => a.slug === slug);
    if (article) {
      return {
        status: 200,
        markdown: [
          `# ${article.title}`,
          "",
          article.excerpt,
          "",
          stripHtmlTags(article.contentHtml),
          "",
        ].join("\n"),
      };
    }
  }
  if (path === "/faq") {
    return {
      status: 200,
      markdown: [
        "# DockMore Frequently Asked Questions",
        "",
        ...DEFAULT_FAQS.flatMap((faq) => [`## ${faq.question}`, faq.answer, ""]),
      ].join("\n"),
    };
  }

  const staticPages: Record<string, { title: string; body: string }> = {
    "/about": {
      title: "About DockMore",
      body: SITE_CONFIG.defaultDescription,
    },
    "/solutions": {
      title: "DockMore Solutions",
      body: "Unified BYOS file browsing, cross-cloud verified transfers, and metadata search for individuals and engineering teams.",
    },
    "/support": {
      title: "DockMore Support",
      body: `Contact support at ${SITE_CONFIG.supportEmail} (${SITE_CONFIG.supportHours}).`,
    },
    "/contact": {
      title: "Contact DockMore",
      body: `Reach us at ${SITE_CONFIG.supportEmail}. Support hours: ${SITE_CONFIG.supportHours}.`,
    },
    "/status": {
      title: "DockMore Service Status",
      body: `Live health endpoint: ${base}/api/v1/health`,
    },
    "/blogs": {
      title: "DockMore Blog",
      body: `Read guides and updates via RSS at ${base}/blogs/rss.xml or browse ${base}/blogs.`,
    },
    "/terms": {
      title: "Terms of Service",
      body: `DockMore Terms of Service: ${base}/terms`,
    },
    "/legal/terms": {
      title: "Terms of Service",
      body: `DockMore Terms of Service: ${base}/terms`,
    },
    "/privacy": {
      title: "Privacy Policy",
      body: `DockMore Privacy Policy: ${base}/privacy. Storage credentials are encrypted server-side with AES-256-GCM.`,
    },
    "/legal/privacy": {
      title: "Privacy Policy",
      body: `DockMore Privacy Policy: ${base}/privacy. Storage credentials are encrypted server-side with AES-256-GCM.`,
    },
    "/refund-policy": {
      title: "Refund Policy",
      body: `DockMore Refund Policy: ${base}/refund-policy. Contact ${SITE_CONFIG.supportEmail} for billing issues.`,
    },
    "/cancellation-policy": {
      title: "Cancellation Policy",
      body: `Cancelling never deletes external cloud files. Details: ${base}/cancellation-policy`,
    },
    "/shipping-delivery": {
      title: "Digital Delivery Policy",
      body: `DockMore is a SaaS web platform delivered immediately online. Details: ${base}/shipping-delivery`,
    },
  };

  const staticPage = staticPages[path];
  if (staticPage) {
    return {
      status: 200,
      markdown: `# ${staticPage.title}\n\n${staticPage.body}\n\n- [Documentation](${base}/docs)\n- [llms.txt](${base}/llms.txt)\n`,
    };
  }

  return { status: 404, markdown: buildNotFoundMarkdown(path, base) };
}
