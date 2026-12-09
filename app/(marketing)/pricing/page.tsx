import type { Metadata } from "next";
import Link from "next/link";
import { PricingCards } from "@/components/marketing/pricing-cards";
import { SeoBreadcrumbs } from "@/components/seo/breadcrumbs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { listDefaultPlans } from "@/config/plans";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Pricing",
  description:
    "Transparent Bring Your Own Storage (BYOS) subscription plans in USD with monthly and annual billing. Start free with no payment method required.",
  path: "/pricing",
});

export default function PricingPage() {
  const plans = listDefaultPlans();

  return (
    <div className="mx-auto max-w-6xl space-y-14 px-4 py-14 sm:px-6">
      <SeoBreadcrumbs
        items={[
          { name: "Home", path: "/" },
          { name: "Pricing", path: "/pricing" },
        ]}
      />
      <div className="mx-auto max-w-2xl space-y-3 text-center">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          Pay for Management, Not Storage Markup
        </h1>
        <p className="text-muted-foreground">
          DockMore plans cover platform features, cross-cloud transfer processing, and metadata
          indexing. External cloud storage and bandwidth remain billed directly by your storage
          providers.
        </p>
      </div>

      <PricingCards plans={plans} />

      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Billing Responsibility Breakdown</h2>
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Resource</TableHead>
                <TableHead>Who Provides It</TableHead>
                <TableHead>Who Bills For It</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell className="font-medium">Actual file storage capacity</TableCell>
                <TableCell>Your cloud storage provider (R2, S3, Drive)</TableCell>
                <TableCell>Your cloud storage provider</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Provider API &amp; egress bandwidth</TableCell>
                <TableCell>Your cloud storage provider</TableCell>
                <TableCell>Your cloud storage provider</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Unified Explorer, Auth &amp; Security</TableCell>
                <TableCell>DockMore</TableCell>
                <TableCell>DockMore subscription</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">
                  Cross-cloud transfer workers &amp; indexing
                </TableCell>
                <TableCell>DockMore infrastructure</TableCell>
                <TableCell>DockMore subscription (subject to plan limits)</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </section>

      <section className="grid gap-6 rounded-xl border bg-muted/20 p-6 md:grid-cols-2 text-sm text-muted-foreground">
        <div className="space-y-2">
          <h3 className="text-base font-semibold text-foreground">
            Upgrades, Renewals &amp; Cancellation
          </h3>
          <p>
            You can start on the Free plan without a payment method. Paid subscriptions (Pro and
            Power) renew automatically monthly or annually unless cancelled prior to renewal.
          </p>
          <p>
            When you cancel, paid features remain active until the end of the current billing
            period. Afterwards, your workspace returns to Free plan limits without deleting your
            connections or external cloud files.
          </p>
        </div>
        <div className="space-y-2">
          <h3 className="text-base font-semibold text-foreground">
            Third-Party Storage &amp; Egress Costs Disclaimer
          </h3>
          <p>
            DockMore plans do not include external storage capacity. Any storage fees, API request
            fees, or data egress charges from Cloudflare R2, Amazon S3, Google Drive, or custom S3
            providers remain billed directly by those providers under your agreements with them.
          </p>
          <p>
            Review our{" "}
            <Link href="/refund-policy" className="text-foreground underline underline-offset-4">
              Refund Policy
            </Link>{" "}
            and{" "}
            <Link
              href="/cancellation-policy"
              className="text-foreground underline underline-offset-4"
            >
              Cancellation Policy
            </Link>{" "}
            for full details.
          </p>
        </div>
      </section>
    </div>
  );
}
