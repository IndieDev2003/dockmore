import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DOCKMORE_OAUTH_SCOPES } from "@/lib/agent/openapi";
import { buildPageMetadata, getBaseUrl } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "DockMore API & Documentation",
  description:
    "API reference, OpenAPI 3.1 spec, OAuth 2.0 + PKCE scopes, machine-readable agent discovery files, and provider connection guides for DockMore.",
  path: "/docs",
});

const DISCOVERY_LINKS = [
  { label: "llms.txt (Agent Summary)", href: "/llms.txt" },
  { label: "llms-full.txt (Expanded Docs)", href: "/llms-full.txt" },
  { label: "OpenAPI 3.1 Specification", href: "/openapi.json" },
  { label: "API Catalog (RFC 9727)", href: "/.well-known/api-catalog" },
  {
    label: "OAuth Authorization Server (RFC 8414)",
    href: "/.well-known/oauth-authorization-server",
  },
  { label: "OAuth Protected Resource (RFC 9728)", href: "/.well-known/oauth-protected-resource" },
];

const PUBLIC_ENDPOINTS = [
  { method: "GET", path: "/api/v1/health", desc: "Service health, MongoDB & Redis status" },
  { method: "GET", path: "/api/v1/billing/plans", desc: "Active Free, Pro, and Power plan limits" },
  { method: "GET", path: "/api/v1/auth/providers", desc: "Enabled social OAuth providers" },
];

const FAQS = [
  {
    q: "Does DockMore store my files?",
    a: "No. DockMore stores only your workspace account, encrypted provider credentials, cached file metadata (names, sizes, types, timestamps), and transfer/activity history. Your actual files remain in your own S3, R2, or Google Drive accounts.",
  },
  {
    q: "What happens if I disconnect a provider or downgrade my plan?",
    a: "Disconnecting a storage account removes the encrypted credentials and DockMore metadata cache only. Cancelling or downgrading a subscription never deletes your connections or your external cloud files.",
  },
  {
    q: "Why does search warn about cache freshness?",
    a: "Unified search queries DockMore's indexed MongoDB metadata cache so results are fast across providers. If files were modified outside DockMore, run Sync Index to refresh metadata.",
  },
  {
    q: "How are S3 and Google Drive credentials protected?",
    a: "Credentials are encrypted server-side using AES-256-GCM envelope encryption with versioned keys and workspace/connection Additional Authenticated Data (AAD). Credentials are never returned to browser state.",
  },
  {
    q: "Why are storage quotas unavailable for Amazon S3 and Cloudflare R2?",
    a: "Standard S3-compatible APIs do not expose account or bucket storage quota endpoints. DockMore displays unavailable metrics honestly rather than inventing numbers.",
  },
];

export default function DocsPage() {
  const baseUrl = getBaseUrl();

  return (
    <div className="mx-auto max-w-4xl space-y-10 px-4 py-14 sm:px-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">DockMore API &amp; Documentation</h1>
        <p className="text-muted-foreground">
          Programmatic REST API reference, OpenAPI 3.1 contract, OAuth 2.0 + PKCE scopes, and
          storage connection guides for humans and AI agents.
        </p>
      </div>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Machine-Readable Discovery &amp; AI Agents</h2>
        <Card>
          <CardContent className="grid gap-2 pt-6 text-sm sm:grid-cols-2">
            {DISCOVERY_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-md border px-3 py-2 text-foreground transition-colors hover:bg-muted"
              >
                <span className="font-medium">{item.label}</span>
                <span className="block text-xs text-muted-foreground">{item.href}</span>
              </Link>
            ))}
          </CardContent>
        </Card>
        <p className="text-xs text-muted-foreground">
          All public marketing and documentation routes support Markdown content negotiation via{" "}
          <code>Accept: text/markdown</code> with <code>Vary: Accept</code>. Start free with no
          credit card required at{" "}
          <Link href="/register" className="underline underline-offset-4">
            /register
          </Link>
          .
        </p>
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold">REST API Quickstart</h2>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Public Read Endpoints (No Auth Required)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <ul className="space-y-2">
              {PUBLIC_ENDPOINTS.map((ep) => (
                <li key={ep.path} className="flex flex-wrap items-center gap-2">
                  <code className="rounded bg-muted px-1.5 py-0.5 text-xs font-semibold">
                    {ep.method}
                  </code>
                  <code className="text-xs">{ep.path}</code>
                  <span className="text-muted-foreground">— {ep.desc}</span>
                </li>
              ))}
            </ul>
            <pre className="overflow-x-auto rounded-lg border bg-muted/40 p-3 text-xs">
              {`curl -s ${baseUrl}/api/v1/health
curl -s ${baseUrl}/api/v1/billing/plans
curl -s -H "Accept: text/markdown" ${baseUrl}/`}
            </pre>
            <p className="text-xs text-muted-foreground">
              Workspace endpoints (<code>/api/v1/connections</code>, <code>/api/v1/files</code>,{" "}
              <code>/api/v1/search</code>, <code>/api/v1/transfers</code>,{" "}
              <code>/api/v1/usage</code>, <code>/api/v1/cloudflare/buckets</code>) require a
              verified Better Auth session or OAuth 2.0 + PKCE token. All errors return structured
              JSON with <code>code</code>, <code>message</code>, <code>category</code>, and{" "}
              <code>resolution</code>.
            </p>
          </CardContent>
        </Card>
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold">OAuth Scopes</h2>
        <Card>
          <CardContent className="grid gap-2 pt-6 text-sm sm:grid-cols-2">
            {Object.entries(DOCKMORE_OAUTH_SCOPES).map(([scope, description]) => (
              <div key={scope} className="rounded-md border p-2.5">
                <code className="text-xs font-semibold">{scope}</code>
                <p className="mt-1 text-xs text-muted-foreground">{description}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Connecting Cloudflare R2 &amp; S3</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            <p>1. Create a scoped API token or IAM user limited to the target bucket.</p>
            <p>
              2. Enter your HTTPS endpoint, region, bucket name, and access keys in Connections.
            </p>
            <p>
              3. DockMore validates SSRF rules and tests bucket connectivity before encrypting keys.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Connecting Google Drive</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            <p>1. Click Connect with Google OAuth on the Connections page.</p>
            <p>2. Complete PKCE-protected Google OAuth consent.</p>
            <p>3. Refresh tokens remain encrypted server-side and are revoked on disconnect.</p>
          </CardContent>
        </Card>
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Frequently Asked Questions</h2>
        <div className="space-y-3">
          {FAQS.map((item) => (
            <Card key={item.q}>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">{item.q}</CardTitle>
              </CardHeader>
              <CardContent className="text-sm leading-relaxed text-muted-foreground">
                {item.a}
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
