import Link from "next/link";
import { SeoBreadcrumbs } from "@/components/seo/breadcrumbs";
import { SITE_CONFIG } from "@/config/site";

export function TermsContent({ path }: { path: string }) {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-14 text-sm leading-relaxed text-muted-foreground sm:px-6">
      <SeoBreadcrumbs
        items={[
          { name: "Home", path: "/" },
          { name: "Terms of Service", path },
        ]}
      />
      <h1 className="text-3xl font-bold tracking-tight text-foreground">Terms of Service</h1>
      <p>
        These Terms of Service govern your access to and use of the {SITE_CONFIG.legalName}{" "}
        (&ldquo;DockMore&rdquo;) cloud storage management software platform. By registering an
        account or using DockMore, you agree to these terms.
      </p>

      <h2 className="text-lg font-semibold text-foreground">1. Service Description (BYOS)</h2>
      <p>
        DockMore provides software tools to connect, browse, search, organize, and transfer files
        across third-party cloud storage providers you authorize (currently Cloudflare R2, Amazon
        S3, S3-compatible storage, and Google Drive). DockMore does not sell, bundle, or provide
        external cloud storage capacity and does not store copies of your files in DockMore-owned
        object storage.
      </p>

      <h2 className="text-lg font-semibold text-foreground">2. Account Requirements</h2>
      <p>
        You must provide accurate registration details, maintain the security of your credentials,
        and ensure you have lawful authorization to connect any third-party cloud storage account or
        bucket linked to your DockMore workspace.
      </p>

      <h2 className="text-lg font-semibold text-foreground">3. Acceptable Use</h2>
      <p>
        You agree not to use DockMore to violate applicable laws, infringe third-party rights,
        distribute malware, probe restricted internal networks (SSRF), bypass subscription usage
        limits, or abuse shared transfer and indexing worker infrastructure.
      </p>

      <h2 className="text-lg font-semibold text-foreground">
        4. Subscriptions, Billing &amp; Renewals
      </h2>
      <p>
        Free workspaces do not require a payment method. Optional paid plans (Pro and Power) are
        billed monthly or annually in the displayed currency via our supported payment gateways
        (Stripe or Razorpay). Subscriptions renew automatically unless cancelled before the next
        billing date. External storage and provider bandwidth fees are billed directly by your
        storage providers.
      </p>

      <h2 className="text-lg font-semibold text-foreground">
        5. Cancellation, Refunds &amp; Suspension
      </h2>
      <p>
        You may cancel a paid subscription at any time as described in our{" "}
        <Link href="/cancellation-policy" className="text-foreground underline underline-offset-4">
          Cancellation Policy
        </Link>
        . Refunds are governed by our{" "}
        <Link href="/refund-policy" className="text-foreground underline underline-offset-4">
          Refund Policy
        </Link>
        . DockMore may suspend workspaces involved in security abuse, non-payment past grace
        periods, or legal compliance requirements.
      </p>

      <h2 className="text-lg font-semibold text-foreground">
        6. Customer Responsibilities &amp; Third-Party Integrations
      </h2>
      <p>
        You retain ownership and responsibility for your external files, IAM/OAuth permissions,
        bucket CORS rules, backups, and compliance obligations. Third-party provider outages, API
        rate limits, and network conditions affect operations and background transfers.
      </p>

      <h2 className="text-lg font-semibold text-foreground">
        7. Availability, Intellectual Property &amp; Liability
      </h2>
      <p>
        While DockMore verifies destination metadata before deleting source files on Move
        operations, the service is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo;
        basis. DockMore and its licensors retain all rights to the DockMore software and branding.
        To the maximum extent permitted by law, DockMore is not liable for indirect or consequential
        damages or third-party cloud provider outages or fees.
      </p>

      <h2 className="text-lg font-semibold text-foreground">8. Disputes &amp; Contact</h2>
      <p>
        If you have billing, account, or legal inquiries, contact{" "}
        <a
          href={`mailto:${SITE_CONFIG.supportEmail}`}
          className="text-foreground underline underline-offset-4"
        >
          {SITE_CONFIG.supportEmail}
        </a>{" "}
        or visit our{" "}
        <Link href="/contact" className="text-foreground underline underline-offset-4">
          Contact page
        </Link>
        .
      </p>
    </div>
  );
}

export function PrivacyContent({ path }: { path: string }) {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-14 text-sm leading-relaxed text-muted-foreground sm:px-6">
      <SeoBreadcrumbs
        items={[
          { name: "Home", path: "/" },
          { name: "Privacy Policy", path },
        ]}
      />
      <h1 className="text-3xl font-bold tracking-tight text-foreground">Privacy Policy</h1>
      <p>
        {SITE_CONFIG.legalName} (&ldquo;DockMore&rdquo;) is a Bring Your Own Storage (BYOS) cloud
        management platform. You retain ownership of your external storage accounts and files.
      </p>

      <h2 className="text-lg font-semibold text-foreground">1. Information We Collect</h2>
      <ul className="list-disc space-y-1.5 pl-5">
        <li>
          <strong>Account &amp; authentication data:</strong> Name, email address, verification
          status, and session metadata managed via Better Auth.
        </li>
        <li>
          <strong>Provider connection metadata &amp; encrypted credentials:</strong> Provider type,
          bucket/endpoint configuration, and S3 access keys or Google OAuth tokens encrypted
          server-side with AES-256-GCM envelope encryption.
        </li>
        <li>
          <strong>Indexed file metadata:</strong> File names, MIME types, sizes, folder IDs, and
          modification timestamps needed for unified search and browsing.
        </li>
        <li>
          <strong>Operational &amp; billing data:</strong> Transfer job status, usage metering
          counters, support tickets, and payment/subscription references (card numbers are handled
          exclusively by Stripe or Razorpay).
        </li>
      </ul>

      <h2 className="text-lg font-semibold text-foreground">
        2. How File Data Is Handled (No DockMore File Hosting)
      </h2>
      <p>
        DockMore does not host or permanently store copies of your external cloud files inside
        DockMore-owned storage. However, certain user-initiated features—such as cross-provider
        background transfers, OAuth provider downloads/uploads, and file previews—require temporary
        in-transit streaming or processing through DockMore servers or background workers.
      </p>

      <h2 className="text-lg font-semibold text-foreground">
        3. Cookies, Analytics &amp; Subprocessors
      </h2>
      <p>
        DockMore uses strictly necessary authentication and security cookies. DockMore uses
        infrastructure subprocessors including MongoDB Atlas (metadata database), Redis (job queues
        and rate limiting), and payment processors (Stripe / Razorpay) when you subscribe to a paid
        plan. Private customer files and credentials are never sent to AI models.
      </p>

      <h2 className="text-lg font-semibold text-foreground">
        4. Retention, Disconnection &amp; Your Rights
      </h2>
      <p>
        Disconnecting a storage account deletes the encrypted credentials and cached metadata from
        DockMore without deleting files in your external cloud storage. Account deletion stops new
        operations, removes stored credentials, and purges or anonymizes workspace data subject to
        statutory billing and audit-log retention requirements.
      </p>

      <h2 className="text-lg font-semibold text-foreground">5. Contact</h2>
      <p>
        For privacy requests or data-deletion assistance, email{" "}
        <a
          href={`mailto:${SITE_CONFIG.supportEmail}`}
          className="text-foreground underline underline-offset-4"
        >
          {SITE_CONFIG.supportEmail}
        </a>
        .
      </p>
    </div>
  );
}
