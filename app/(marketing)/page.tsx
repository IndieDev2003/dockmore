import {
  ArrowRight,
  CheckCircle2,
  Cloud,
  Database,
  HardDrive,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/seo/json-ld";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { listDefaultPlans } from "@/config/plans";
import { FEATURE_PAGES, PROVIDER_PAGES, SITE_CONFIG } from "@/config/site";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { buildSoftwareApplicationJsonLd } from "@/lib/seo/structured-data";

export const metadata: Metadata = buildPageMetadata({
  title: SITE_CONFIG.defaultTitle,
  description: SITE_CONFIG.defaultDescription,
  path: "/",
});

const HIGHLIGHTS = [
  {
    icon: HardDrive,
    title: "Bring Your Own Storage",
    description:
      "Connect Cloudflare R2, Amazon S3, S3-compatible buckets, and Google Drive. Pay your providers directly for capacity; pay DockMore only for management.",
  },
  {
    icon: Lock,
    title: "AES-256-GCM Envelope Encryption",
    description:
      "API keys and OAuth refresh tokens are encrypted per workspace with versioned keys on the server and never sent to the browser.",
  },
  {
    icon: RefreshCw,
    title: "Verified Cross-Cloud Transfers",
    description:
      "Copy or move files between S3, R2, and Google Drive via BullMQ workers with size/checksum verification before source deletion.",
  },
  {
    icon: Search,
    title: "Unified Metadata Search",
    description:
      "Search across indexed filenames, types, providers, sizes, and timestamps without indexing private file contents.",
  },
  {
    icon: ShieldCheck,
    title: "Strict Tenant Isolation",
    description:
      "Every storage connection, metadata record, and background transfer job is scoped and verified to its owner workspace.",
  },
  {
    icon: Database,
    title: "Honest Provider Semantics",
    description:
      "No fake quotas or forced folder merging. Disconnecting an account or cancelling a plan never deletes your external cloud files.",
  },
];

export default function MarketingHomePage() {
  const plans = listDefaultPlans();

  return (
    <div>
      <JsonLd data={buildSoftwareApplicationJsonLd()} />
      {/* Hero */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <div className="mx-auto max-w-3xl text-center">
          <Badge variant="secondary" className="mb-4">
            Bring Your Own Storage (BYOS) SaaS
          </Badge>
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
            One platform. Multiple cloud providers. Your storage. Your control.
          </h1>
          <p className="mt-5 text-base text-muted-foreground sm:text-lg">
            DockMore unifies your Cloudflare R2, Amazon S3, S3-compatible buckets, and Google Drive
            inside one fast workspace — without migrating your files or paying markup on cloud
            storage capacity.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Button size="lg" render={<Link href="/register" />}>
              Start Free (No Card Required)
              <ArrowRight className="size-4" />
            </Button>
            <Button variant="outline" size="lg" render={<Link href="/pricing" />}>
              Compare Plans
            </Button>
          </div>
          <p className="mt-4 text-xs text-muted-foreground">
            Supported today: Cloudflare R2 · Amazon S3 · Custom S3-Compatible · Google Drive
          </p>
        </div>

        <div className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {HIGHLIGHTS.map((item) => (
            <Card key={item.title}>
              <CardHeader>
                <div className="mb-2 flex size-9 items-center justify-center rounded-lg bg-muted">
                  <item.icon className="size-4" />
                </div>
                <CardTitle className="text-base">{item.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <CardDescription className="leading-relaxed">{item.description}</CardDescription>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* What DockMore stores vs does not store */}
      <section className="border-y bg-muted/25 py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-2xl font-semibold tracking-tight">Transparent Data Ownership</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Know exactly where your files live and what DockMore manages.
            </p>
          </div>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Cloud className="size-4" />
                  Stored &amp; Billed by Your Cloud Providers
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm text-muted-foreground">
                <p className="flex items-center gap-2">
                  <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                  100% of your actual file objects and folder hierarchies
                </p>
                <p className="flex items-center gap-2">
                  <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                  External cloud storage capacity &amp; provider egress bandwidth
                </p>
                <p className="flex items-center gap-2">
                  <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                  Provider-level retention, versioning, and IAM permissions
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShieldCheck className="size-4" />
                  Managed by DockMore
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm text-muted-foreground">
                <p className="flex items-center gap-2">
                  <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                  Workspace account, encrypted provider credentials &amp; OAuth tokens
                </p>
                <p className="flex items-center gap-2">
                  <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                  Indexed file metadata cache (names, sizes, types, modified dates)
                </p>
                <p className="flex items-center gap-2">
                  <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                  Background transfer queues, sync cursors, favorites &amp; activity logs
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* Pricing preview */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-2xl font-semibold tracking-tight">Simple Platform Plans</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Start free without a payment method. Upgrade only when you need higher connection,
            transfer, or metadata sync allowances.
          </p>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {plans.map((plan) => (
            <Card key={plan.code} className={plan.code === "pro" ? "border-primary" : undefined}>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-lg">{plan.name}</CardTitle>
                  {plan.code === "pro" && <Badge>Popular</Badge>}
                </div>
                <CardDescription>{plan.description}</CardDescription>
                <p className="pt-2 text-3xl font-bold">
                  ${plan.monthlyPrice}
                  <span className="text-sm font-normal text-muted-foreground">/mo</span>
                </p>
              </CardHeader>
              <CardContent className="space-y-2 text-sm text-muted-foreground">
                <p>Up to {plan.limits.maxConnections} storage connections</p>
                <p>{plan.limits.monthlyTransferJobs.toLocaleString()} monthly transfer jobs</p>
                <p>{plan.limits.maxFileOperations.toLocaleString()} monthly file operations</p>
                <p>
                  {plan.limits.advancedSearchEnabled
                    ? "Advanced unified search"
                    : "Basic unified search"}
                </p>
                <div className="pt-4">
                  <Button
                    variant={plan.code === "pro" ? "default" : "outline"}
                    className="w-full"
                    render={<Link href={plan.code === "free" ? "/register" : "/pricing"} />}
                  >
                    {plan.code === "free" ? "Create Free Account" : `Choose ${plan.name}`}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Internal links to dedicated SEO feature & provider pages */}
      <section className="border-t bg-muted/20 py-14">
        <div className="mx-auto max-w-6xl space-y-10 px-4 sm:px-6">
          <div className="grid gap-8 md:grid-cols-2">
            <div className="space-y-3">
              <h2 className="text-xl font-semibold">Core Platform Capabilities</h2>
              <p className="text-sm text-muted-foreground">
                Explore how DockMore handles multi-cloud browsing, search, and worker-backed
                transfers.
              </p>
              <ul className="grid gap-2 text-sm sm:grid-cols-2">
                {FEATURE_PAGES.map((feat) => (
                  <li key={feat.slug}>
                    <Link
                      href={`/features/${feat.slug}`}
                      className="text-foreground underline-offset-4 hover:underline"
                    >
                      {feat.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-3">
              <h2 className="text-xl font-semibold">Supported Storage Integrations</h2>
              <p className="text-sm text-muted-foreground">
                Inspect supported operations, permissions, and provider limitations before
                connecting.
              </p>
              <ul className="grid gap-2 text-sm sm:grid-cols-2">
                {PROVIDER_PAGES.map((prov) => (
                  <li key={prov.slug}>
                    <Link
                      href={`/integrations/${prov.slug}`}
                      className="text-foreground underline-offset-4 hover:underline"
                    >
                      {prov.name}
                    </Link>
                  </li>
                ))}
                <li>
                  <Link
                    href="/compare"
                    className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                  >
                    Workflow Comparisons &rarr;
                  </Link>
                </li>
                <li>
                  <Link
                    href="/blogs"
                    className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                  >
                    Engineering &amp; BYOS Blog &rarr;
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
