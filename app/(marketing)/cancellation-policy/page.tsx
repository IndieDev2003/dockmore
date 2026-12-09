import type { Metadata } from "next";
import Link from "next/link";
import { SeoBreadcrumbs } from "@/components/seo/breadcrumbs";
import { SITE_CONFIG } from "@/config/site";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Cancellation Policy",
  description:
    "How to cancel a DockMore subscription, what happens to your access through the billing period, and why external cloud files are never deleted.",
  path: "/cancellation-policy",
});

export default function CancellationPolicyPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-14 text-sm leading-relaxed text-muted-foreground sm:px-6">
      <SeoBreadcrumbs
        items={[
          { name: "Home", path: "/" },
          { name: "Cancellation Policy", path: "/cancellation-policy" },
        ]}
      />
      <h1 className="text-3xl font-bold tracking-tight text-foreground">Cancellation Policy</h1>
      <p>You may cancel a paid DockMore subscription at any time with no cancellation penalty.</p>

      <h2 className="text-lg font-semibold text-foreground">1. How to Cancel</h2>
      <p>
        Signed-in customers can cancel directly from the{" "}
        <Link href="/billing" className="text-foreground underline underline-offset-4">
          Billing &amp; Plan
        </Link>{" "}
        page or via the billing portal. You may also contact{" "}
        <a
          href={`mailto:${SITE_CONFIG.supportEmail}`}
          className="text-foreground underline underline-offset-4"
        >
          {SITE_CONFIG.supportEmail}
        </a>{" "}
        for assistance.
      </p>

      <h2 className="text-lg font-semibold text-foreground">2. Access Until Period End</h2>
      <p>
        When you cancel a monthly or annual subscription, automatic renewal is stopped and your paid
        plan entitlements remain active until the end of your already-paid billing period.
      </p>

      <h2 className="text-lg font-semibold text-foreground">
        3. What Happens After Downgrade to Free
      </h2>
      <ul className="list-disc space-y-1.5 pl-5">
        <li>
          <strong>External files remain untouched:</strong> DockMore never deletes files inside your
          Cloudflare R2, Amazon S3, custom S3, or Google Drive accounts.
        </li>
        <li>
          <strong>Connections are preserved:</strong> DockMore never silently deletes your stored
          connections. If your active connections exceed the Free tier allowance, existing
          connections remain viewable while adding new connections or paid-only sync schedules is
          restricted until you remove excess connections or re-upgrade.
        </li>
        <li>
          <strong>Account data:</strong> Your workspace, favorites, and activity history stay intact
          unless you explicitly request account deletion in Settings.
        </li>
      </ul>
    </div>
  );
}
