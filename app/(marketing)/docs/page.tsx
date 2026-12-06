import type { Metadata } from "next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Documentation & FAQ",
};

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
  return (
    <div className="mx-auto max-w-4xl space-y-10 px-4 py-14 sm:px-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">Documentation &amp; FAQ</h1>
        <p className="text-muted-foreground">
          How DockMore connects to your cloud accounts, protects credentials, and executes
          cross-cloud transfers.
        </p>
      </div>

      <section className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Connecting Cloudflare R2 &amp; S3</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground space-y-2">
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
          <CardContent className="text-sm text-muted-foreground space-y-2">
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
              <CardContent className="text-sm text-muted-foreground leading-relaxed">
                {item.a}
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
