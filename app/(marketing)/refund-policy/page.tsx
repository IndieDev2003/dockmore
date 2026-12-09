import type { Metadata } from "next";
import Link from "next/link";
import { SeoBreadcrumbs } from "@/components/seo/breadcrumbs";
import { SITE_CONFIG } from "@/config/site";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Refund Policy",
  description:
    "DockMore subscription refund eligibility, duplicate or accidental payment handling, request process, and processing timelines.",
  path: "/refund-policy",
});

export default function RefundPolicyPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-14 text-sm leading-relaxed text-muted-foreground sm:px-6">
      <SeoBreadcrumbs
        items={[
          { name: "Home", path: "/" },
          { name: "Refund Policy", path: "/refund-policy" },
        ]}
      />
      <h1 className="text-3xl font-bold tracking-tight text-foreground">Refund Policy</h1>
      <p>
        This Refund Policy applies to paid DockMore software subscriptions (Pro and Power) billed by{" "}
        {SITE_CONFIG.legalName} through our payment providers (Stripe or Razorpay).
      </p>

      <h2 className="text-lg font-semibold text-foreground">1. Duplicate &amp; Failed Payments</h2>
      <p>
        If a technical or gateway issue results in a duplicate charge or a failed transaction where
        funds were debited without activating your subscription, you are eligible for a full refund
        of the duplicate or unfulfilled charge once verified against gateway records.
      </p>

      <h2 className="text-lg font-semibold text-foreground">
        2. Accidental Charges &amp; Initial Subscriptions
      </h2>
      <p>
        Because DockMore offers a permanent Free tier with no card required, we encourage trying the
        platform before upgrading. If an accidental initial purchase or renewal occurs, contact us
        within 7 calendar days of the transaction date and we will review the request based on
        account usage and applicable consumer protection rules.
      </p>

      <h2 className="text-lg font-semibold text-foreground">3. Non-Refundable Items</h2>
      <p>
        DockMore cannot refund charges billed directly by third-party cloud storage providers (such
        as Cloudflare R2, Amazon S3, or Google Drive) for external storage capacity, API operations,
        or egress bandwidth. Partial-month usage outside duplicate/error cases is ordinarily handled
        via cancellation at period end rather than prorated refunds, except where required by
        applicable law.
      </p>

      <h2 className="text-lg font-semibold text-foreground">4. How to Request a Refund</h2>
      <p>
        Email{" "}
        <a
          href={`mailto:${SITE_CONFIG.supportEmail}`}
          className="text-foreground underline underline-offset-4"
        >
          {SITE_CONFIG.supportEmail}
        </a>{" "}
        or open a Billing &amp; Payments ticket inside{" "}
        <Link href="/dashboard/support" className="text-foreground underline underline-offset-4">
          Dashboard Support
        </Link>{" "}
        with your workspace email, payment date, and invoice or payment reference ID. Approved
        refunds are issued back to the original payment method through the payment gateway and
        typically appear within 5 to 10 business days depending on your bank or card issuer.
      </p>
    </div>
  );
}
