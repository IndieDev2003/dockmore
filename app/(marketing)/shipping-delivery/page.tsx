import type { Metadata } from "next";
import Link from "next/link";
import { SeoBreadcrumbs } from "@/components/seo/breadcrumbs";
import { SITE_CONFIG } from "@/config/site";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Digital Service Delivery Policy",
  description:
    "DockMore is a digital SaaS product with no physical shipping. Learn how workspace and paid plan access are provisioned.",
  path: "/shipping-delivery",
});

export default function ShippingDeliveryPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-14 text-sm leading-relaxed text-muted-foreground sm:px-6">
      <SeoBreadcrumbs
        items={[
          { name: "Home", path: "/" },
          { name: "Digital Delivery Policy", path: "/shipping-delivery" },
        ]}
      />
      <h1 className="text-3xl font-bold tracking-tight text-foreground">
        Digital Service Delivery Policy
      </h1>
      <p>
        {SITE_CONFIG.brandName} is a 100% digital Software-as-a-Service (SaaS) platform. We do not
        sell, pack, or ship any physical goods, hardware, or physical media.
      </p>

      <h2 className="text-lg font-semibold text-foreground">1. Account &amp; Free Plan Access</h2>
      <p>
        Immediately after registering and verifying your email address, your personal DockMore
        workspace is provisioned online on the Free plan with no shipping required.
      </p>

      <h2 className="text-lg font-semibold text-foreground">2. Paid Subscription Activation</h2>
      <p>
        When you upgrade to a paid plan (Pro or Power), your subscription entitlements are activated
        automatically as soon as our backend verifies the signed payment confirmation webhook from
        the payment gateway (Stripe or Razorpay). Invoices and payment history appear directly in
        your{" "}
        <Link href="/billing" className="text-foreground underline underline-offset-4">
          Billing &amp; Plan
        </Link>{" "}
        dashboard.
      </p>

      <h2 className="text-lg font-semibold text-foreground">
        3. Delayed Activation or Gateway Issues
      </h2>
      <p>
        If a payment succeeds with your bank or card issuer but your workspace plan does not update
        within a few minutes, please check your Billing page or contact{" "}
        <a
          href={`mailto:${SITE_CONFIG.supportEmail}`}
          className="text-foreground underline underline-offset-4"
        >
          {SITE_CONFIG.supportEmail}
        </a>{" "}
        (or open a ticket via{" "}
        <Link href="/support" className="text-foreground underline underline-offset-4">
          Support
        </Link>
        ) with your payment reference so we can reconcile it with the payment gateway.
      </p>
    </div>
  );
}
