import { Activity, BookOpen, LifeBuoy, Mail, MessageSquare } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SeoBreadcrumbs } from "@/components/seo/breadcrumbs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SITE_CONFIG } from "@/config/site";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Customer Support",
  description:
    "Get help with DockMore storage connections, cross-cloud transfers, billing, and account security.",
  path: "/support",
});

export default function PublicSupportPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-10 px-4 py-14 sm:px-6">
      <SeoBreadcrumbs
        items={[
          { name: "Home", path: "/" },
          { name: "Support", path: "/support" },
        ]}
      />

      <header className="max-w-2xl space-y-3">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">DockMore Support</h1>
        <p className="text-muted-foreground">
          Choose the fastest channel for your question. Signed-in customers can create tracked
          support tickets directly inside their workspace.
        </p>
      </header>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <LifeBuoy className="size-4 text-primary" />
              Workspace Support Tickets (Recommended)
            </CardTitle>
            <CardDescription>
              Track ticket status, attach logs or screenshots, and reply in one thread.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-muted-foreground">
            <p>
              Support staff review connection metadata and billing status only when authorized and
              never have access to your decrypted storage credentials or private files.
            </p>
            <Button render={<Link href="/dashboard/support" />}>Open Support Portal</Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Mail className="size-4 text-primary" />
              Direct Email &amp; Pre-Sales Contact
            </CardTitle>
            <CardDescription>{SITE_CONFIG.supportHours}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-muted-foreground">
            <p>
              Email:{" "}
              <a
                href={`mailto:${SITE_CONFIG.supportEmail}`}
                className="font-medium text-foreground underline underline-offset-4"
              >
                {SITE_CONFIG.supportEmail}
              </a>
            </p>
            <Button variant="outline" render={<Link href="/contact" />}>
              <MessageSquare className="size-4" />
              Use Contact Form
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BookOpen className="size-4 text-primary" />
              Help Center &amp; Guides
            </CardTitle>
            <CardDescription>
              Step-by-step setup guides for Cloudflare R2, Amazon S3, and Google Drive.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" render={<Link href="/help" />}>
              Browse Help Center
            </Button>
            <Button variant="ghost" size="sm" render={<Link href="/faq" />}>
              Read FAQ
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="size-4 text-primary" />
              Service Status
            </CardTitle>
            <CardDescription>
              Verify live database, worker queue, and API availability.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" size="sm" render={<Link href="/status" />}>
              View System Status
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
