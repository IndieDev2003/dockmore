import { Cloud } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { SITE_CONFIG } from "@/config/site";

export default function MarketingLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
              <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <Cloud className="size-4" aria-hidden="true" />
              </span>
              <span>DockMore</span>
            </Link>
            <nav
              aria-label="Main navigation"
              className="hidden items-center gap-5 text-sm text-muted-foreground md:flex"
            >
              <Link href="/features" className="transition-colors hover:text-foreground">
                Features
              </Link>
              <Link href="/integrations" className="transition-colors hover:text-foreground">
                Integrations
              </Link>
              <Link href="/pricing" className="transition-colors hover:text-foreground">
                Pricing
              </Link>
              <Link href="/docs" className="transition-colors hover:text-foreground">
                Docs
              </Link>
              <Link href="/blogs" className="transition-colors hover:text-foreground">
                Blog
              </Link>
              <Link href="/help" className="transition-colors hover:text-foreground">
                Help
              </Link>
              <Link href="/support" className="transition-colors hover:text-foreground">
                Support
              </Link>
            </nav>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" render={<Link href="/login" />}>
              Sign in
            </Button>
            <Button size="sm" render={<Link href="/register" />}>
              Start Free
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t bg-muted/20 py-12 text-xs text-muted-foreground">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 sm:grid-cols-2 md:grid-cols-5 sm:px-6">
          <div className="space-y-2 md:col-span-2">
            <p className="text-sm font-semibold text-foreground">{SITE_CONFIG.legalName}</p>
            <p className="max-w-sm leading-relaxed">
              Bring Your Own Storage (BYOS) management platform. DockMore never sells storage
              capacity or hosts your files — your files remain inside your own cloud storage
              accounts.
            </p>
            <p>
              Support:{" "}
              <a
                href={`mailto:${SITE_CONFIG.supportEmail}`}
                className="text-foreground underline underline-offset-4"
              >
                {SITE_CONFIG.supportEmail}
              </a>
            </p>
          </div>

          <div className="space-y-2">
            <p className="font-medium text-foreground">Product</p>
            <ul className="space-y-1.5">
              <li>
                <Link href="/features" className="hover:text-foreground">
                  Features
                </Link>
              </li>
              <li>
                <Link href="/integrations" className="hover:text-foreground">
                  Integrations
                </Link>
              </li>
              <li>
                <Link href="/providers" className="hover:text-foreground">
                  Providers
                </Link>
              </li>
              <li>
                <Link href="/solutions" className="hover:text-foreground">
                  Solutions
                </Link>
              </li>
              <li>
                <Link href="/compare" className="hover:text-foreground">
                  Compare
                </Link>
              </li>
              <li>
                <Link href="/pricing" className="hover:text-foreground">
                  Pricing
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <p className="font-medium text-foreground">Resources &amp; Support</p>
            <ul className="space-y-1.5">
              <li>
                <Link href="/docs" className="hover:text-foreground">
                  API &amp; Docs
                </Link>
              </li>
              <li>
                <Link href="/openapi.json" className="hover:text-foreground">
                  OpenAPI Spec
                </Link>
              </li>
              <li>
                <Link href="/llms.txt" className="hover:text-foreground">
                  llms.txt
                </Link>
              </li>
              <li>
                <Link href="/blogs" className="hover:text-foreground">
                  Blog
                </Link>
              </li>
              <li>
                <Link href="/help" className="hover:text-foreground">
                  Help Center
                </Link>
              </li>
              <li>
                <Link href="/support" className="hover:text-foreground">
                  Support
                </Link>
              </li>
              <li>
                <Link href="/faq" className="hover:text-foreground">
                  FAQ
                </Link>
              </li>
              <li>
                <Link href="/status" className="hover:text-foreground">
                  Service Status
                </Link>
              </li>
              <li>
                <Link href="/about" className="hover:text-foreground">
                  About
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-foreground">
                  Contact
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <p className="font-medium text-foreground">Policies &amp; Legal</p>
            <ul className="space-y-1.5">
              <li>
                <Link href="/terms" className="hover:text-foreground">
                  Terms of Service
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="hover:text-foreground">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/refund-policy" className="hover:text-foreground">
                  Refund Policy
                </Link>
              </li>
              <li>
                <Link href="/cancellation-policy" className="hover:text-foreground">
                  Cancellation Policy
                </Link>
              </li>
              <li>
                <Link href="/shipping-delivery" className="hover:text-foreground">
                  Digital Delivery Policy
                </Link>
              </li>
            </ul>
          </div>
        </div>
      </footer>
    </div>
  );
}
