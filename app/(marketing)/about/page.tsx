import type { Metadata } from "next";
import Link from "next/link";
import { SeoBreadcrumbs } from "@/components/seo/breadcrumbs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SITE_CONFIG } from "@/config/site";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "About DockMore",
  description:
    "Learn how DockMore's Bring Your Own Storage (BYOS) platform works, who it serves, and what DockMore does and does not provide.",
  path: "/about",
});

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-10 px-4 py-14 sm:px-6">
      <SeoBreadcrumbs
        items={[
          { name: "Home", path: "/" },
          { name: "About", path: "/about" },
        ]}
      />

      <header className="space-y-3">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          About {SITE_CONFIG.brandName}
        </h1>
        <p className="text-base leading-relaxed text-muted-foreground">
          {SITE_CONFIG.legalName} builds DockMore, a Bring Your Own Storage (BYOS) cloud-storage
          management platform designed to give individuals, developers, and technical teams one
          secure control plane across multiple cloud providers.
        </p>
      </header>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">What DockMore Provides</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            <p>
              &bull; Unified file explorer for Cloudflare R2, Amazon S3, S3-compatible buckets, and
              Google Drive.
            </p>
            <p>&bull; Envelope-encrypted credential management (AES-256-GCM) and PKCE OAuth.</p>
            <p>&bull; Worker-backed cross-provider transfers with destination verification.</p>
            <p>
              &bull; Workspace-isolated metadata search, favorites, recent files, and sync cursors.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">What DockMore Does Not Provide</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            <p>&bull; DockMore never sells, bundles, or hosts external cloud storage capacity.</p>
            <p>&bull; DockMore does not mark up your S3, R2, or Google Drive storage bills.</p>
            <p>
              &bull; Disconnecting an account or cancelling a plan never deletes your cloud files.
            </p>
            <p>&bull; Private customer files are never scanned or shared with AI models.</p>
          </CardContent>
        </Card>
      </div>

      <section className="space-y-3 rounded-xl border bg-muted/20 p-6 text-sm text-muted-foreground">
        <h2 className="text-lg font-semibold text-foreground">Who DockMore Serves</h2>
        <p>
          DockMore is built for engineers, creators, and teams who keep object assets in Cloudflare
          R2 or Amazon S3 alongside operational documents in Google Drive, and want reliable
          management and cross-cloud transfers without locking data into a storage reseller.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <Button render={<Link href="/pricing" />}>View Plans</Button>
          <Button variant="outline" render={<Link href="/contact" />}>
            Contact Us
          </Button>
        </div>
      </section>
    </div>
  );
}
