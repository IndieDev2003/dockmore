import { Cloud } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

export default function MarketingLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
              <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <Cloud className="size-4" />
              </span>
              <span>DockMore</span>
            </Link>
            <nav className="hidden items-center gap-5 text-sm text-muted-foreground md:flex">
              <Link href="/features" className="transition-colors hover:text-foreground">
                Features
              </Link>
              <Link href="/pricing" className="transition-colors hover:text-foreground">
                Pricing
              </Link>
              <Link href="/docs" className="transition-colors hover:text-foreground">
                Docs &amp; FAQ
              </Link>
              <Link href="/contact" className="transition-colors hover:text-foreground">
                Contact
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

      <footer className="border-t bg-muted/20 py-10 text-xs text-muted-foreground">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 sm:grid-cols-4 sm:px-6">
          <div className="space-y-2 sm:col-span-2">
            <p className="text-sm font-semibold text-foreground">DockMore</p>
            <p className="max-w-md leading-relaxed">
              Bring Your Own Storage (BYOS) management platform. DockMore never sells storage
              capacity or hosts your files — your data stays inside your own cloud storage
              accounts.
            </p>
          </div>
          <div className="space-y-2">
            <p className="font-medium text-foreground">Product</p>
            <ul className="space-y-1.5">
              <li>
                <Link href="/features" className="hover:text-foreground">
                  Features &amp; Providers
                </Link>
              </li>
              <li>
                <Link href="/pricing" className="hover:text-foreground">
                  Pricing
                </Link>
              </li>
              <li>
                <Link href="/docs" className="hover:text-foreground">
                  Documentation &amp; FAQ
                </Link>
              </li>
            </ul>
          </div>
          <div className="space-y-2">
            <p className="font-medium text-foreground">Company &amp; Legal</p>
            <ul className="space-y-1.5">
              <li>
                <Link href="/legal/privacy" className="hover:text-foreground">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/legal/terms" className="hover:text-foreground">
                  Terms of Service
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-foreground">
                  Contact
                </Link>
              </li>
            </ul>
          </div>
        </div>
      </footer>
    </div>
  );
}
