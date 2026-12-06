import { ArrowRight, Cloud, HardDrive, Lock, RefreshCw, Search, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const FEATURES = [
  {
    icon: HardDrive,
    title: "Bring Your Own Storage",
    description:
      "Connect Cloudflare R2, Amazon S3, S3-compatible buckets, and Google Drive. Your files stay in your accounts.",
  },
  {
    icon: Lock,
    title: "Envelope-Encrypted Credentials",
    description:
      "Provider keys and OAuth tokens are encrypted with AES-256-GCM on the server and never exposed to the browser.",
  },
  {
    icon: RefreshCw,
    title: "Cross-Cloud Transfers",
    description:
      "Copy or move files between providers via background streaming workers with verification and retry support.",
  },
  {
    icon: Search,
    title: "Unified Metadata Search",
    description:
      "Search across indexed connected storage with provider filters, file types, sizes, and transparent index freshness.",
  },
  {
    icon: ShieldCheck,
    title: "Honest Capabilities & Safety",
    description:
      "Disconnecting an account never deletes cloud files, and every provider declares its exact supported actions.",
  },
  {
    icon: Cloud,
    title: "Extensible Provider Adapters",
    description:
      "Built on a clean adapter architecture ready for S3-compatible services, Google Drive, Dropbox, and OneDrive.",
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-30 border-b bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Cloud className="size-4" />
            </span>
            <span>DockMore</span>
          </Link>
          <nav className="flex items-center gap-2">
            <Button variant="ghost" size="sm" render={<Link href="/login" />}>
              Sign in
            </Button>
            <Button size="sm" render={<Link href="/register" />}>
              Get started
            </Button>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
          <div className="mx-auto max-w-3xl text-center">
            <Badge variant="secondary" className="mb-4">
              Personal Unified Cloud Storage Manager (BYOS)
            </Badge>
            <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
              One platform. Multiple cloud providers. Complete control over your files.
            </h1>
            <p className="mt-5 text-base text-muted-foreground sm:text-lg">
              DockMore connects your existing cloud storage accounts into one centralized workspace.
              Browse, upload, preview, search, and transfer files across providers without migrating
              your data into third-party hosting.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Button size="lg" render={<Link href="/register" />}>
                Create your workspace
                <ArrowRight className="size-4" />
              </Button>
              <Button variant="outline" size="lg" render={<Link href="/dashboard" />}>
                Open Dashboard
              </Button>
            </div>
          </div>

          <div className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => (
              <Card key={feature.title} className="border-border/80">
                <CardHeader>
                  <div className="mb-2 flex size-9 items-center justify-center rounded-lg bg-muted text-foreground">
                    <feature.icon className="size-4" />
                  </div>
                  <CardTitle className="text-base">{feature.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription className="leading-relaxed">
                    {feature.description}
                  </CardDescription>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t py-6 text-center text-xs text-muted-foreground">
        <div className="mx-auto max-w-6xl px-4">
          DockMore manages your storage connections; your files remain in your own cloud providers.
        </div>
      </footer>
    </div>
  );
}
