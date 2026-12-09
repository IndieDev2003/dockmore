import type { Metadata } from "next";
import Link from "next/link";
import { SeoBreadcrumbs } from "@/components/seo/breadcrumbs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { FEATURE_PAGES } from "@/config/site";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Features & Supported Providers",
  description:
    "Explore DockMore's unified cloud explorer, verified BullMQ cross-provider transfers, workspace metadata search, and honest provider capabilities.",
  path: "/features",
});

const PROVIDER_MATRIX = [
  {
    name: "Cloudflare R2",
    status: "Available",
    auth: "S3 Access Keys",
    directUpload: "Yes (Presigned + Multipart)",
    quota: "Unavailable (not exposed by S3 API)",
    sync: "Paginated reconciliation",
  },
  {
    name: "Amazon S3",
    status: "Available",
    auth: "IAM Access Keys",
    directUpload: "Yes (Presigned + Multipart)",
    quota: "Unavailable (not exposed by S3 API)",
    sync: "Paginated reconciliation",
  },
  {
    name: "Custom S3-Compatible",
    status: "Available",
    auth: "Access Keys + SSRF-checked HTTPS endpoint",
    directUpload: "Yes (Presigned + Multipart)",
    quota: "Unavailable",
    sync: "Paginated reconciliation",
  },
  {
    name: "Backblaze B2, Wasabi & DO Spaces",
    status: "Available",
    auth: "S3-Compatible Access Keys",
    directUpload: "Yes (Presigned + Multipart)",
    quota: "Unavailable (not exposed by S3 API)",
    sync: "Paginated reconciliation",
  },
  {
    name: "Google Drive, Dropbox, OneDrive & Box",
    status: "Available",
    auth: "OAuth 2.0 + PKCE",
    directUpload: "Server-streamed (tokens never exposed)",
    quota: "Available (live provider quota APIs)",
    sync: "Incremental cursor / delta / events sync",
  },
];

export default function FeaturesPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-12 px-4 py-14 sm:px-6">
      <SeoBreadcrumbs
        items={[
          { name: "Home", path: "/" },
          { name: "Features", path: "/features" },
        ]}
      />
      <div className="max-w-3xl space-y-3">
        <Badge variant="secondary">Platform Capabilities</Badge>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          Unified management built around real provider capabilities
        </h1>
        <p className="text-muted-foreground">
          DockMore adapts to each storage provider&apos;s actual API instead of pretending every
          cloud behaves identically.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Unified Explorer &amp; File Operations</CardTitle>
            <CardDescription>
              Browse individual buckets/drives live or query All Files across indexed metadata.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground space-y-1.5">
            <p>
              &bull; Create folders, rename items, delete with confirmation &amp; bulk delete
              reporting
            </p>
            <p>
              &bull; Direct presigned &amp; multipart uploads for S3/R2; secure server streaming for
              OAuth providers
            </p>
            <p>&bull; Inline preview for images, PDFs, text/code, audio, and video</p>
            <p>&bull; Workspace-scoped Favorites and Recent Files metadata</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Background Transfer Engine</CardTitle>
            <CardDescription>
              Powered by Redis and BullMQ workers independent of HTTP request lifecycles.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground space-y-1.5">
            <p>&bull; Native copy when source &amp; destination share a connection</p>
            <p>&bull; Cross-cloud streaming with multipart destination uploads</p>
            <p>
              &bull; Mandatory destination size/checksum verification before source deletion on Move
            </p>
            <p>
              &bull; Idempotency keys, retries with exponential backoff, and safe partial-move
              recovery
            </p>
          </CardContent>
        </Card>
      </div>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Provider Compatibility Matrix</h2>
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Provider</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Authentication</TableHead>
                <TableHead>Uploads</TableHead>
                <TableHead>Quota Metrics</TableHead>
                <TableHead>Metadata Sync</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {PROVIDER_MATRIX.map((row) => (
                <TableRow key={row.name}>
                  <TableCell className="font-medium">{row.name}</TableCell>
                  <TableCell>
                    <Badge variant={row.status === "Available" ? "secondary" : "outline"}>
                      {row.status}
                    </Badge>
                  </TableCell>
                  <TableCell>{row.auth}</TableCell>
                  <TableCell>{row.directUpload}</TableCell>
                  <TableCell>{row.quota}</TableCell>
                  <TableCell>{row.sync}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <div className="flex items-center justify-between rounded-xl border bg-muted/30 p-6">
        <div>
          <h3 className="text-lg font-semibold">Ready to unify your storage?</h3>
          <p className="text-sm text-muted-foreground">
            Create a free workspace in seconds — no credit card required.
          </p>
        </div>
        <Button render={<Link href="/register" />}>Create Free Account</Button>
      </div>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Explore Feature Deep Dives</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURE_PAGES.map((feat) => (
            <Card key={feat.slug}>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">{feat.title}</CardTitle>
                <CardDescription>{feat.description}</CardDescription>
              </CardHeader>
              <CardContent>
                <Button
                  variant="outline"
                  size="sm"
                  render={<Link href={`/features/${feat.slug}`} />}
                >
                  Learn more
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
