import type { Metadata } from "next";
import Link from "next/link";
import { ContactForm } from "@/components/marketing/contact-form";
import { SeoBreadcrumbs } from "@/components/seo/breadcrumbs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SITE_CONFIG } from "@/config/site";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Contact",
  description:
    "Contact DockMore customer support for subscription, billing, security, or cloud storage integration questions.",
  path: "/contact",
});

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-10 px-4 py-14 sm:px-6">
      <SeoBreadcrumbs
        items={[
          { name: "Home", path: "/" },
          { name: "Contact", path: "/contact" },
        ]}
      />

      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">Contact {SITE_CONFIG.brandName}</h1>
        <p className="text-muted-foreground">
          Questions about subscriptions, BYOS security, billing, or provider permissions? Reach us
          directly or submit an inquiry below.
        </p>
      </div>

      <div className="grid gap-8 md:grid-cols-5">
        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Business &amp; Support Details</CardTitle>
            <CardDescription>Verified customer support channels.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-muted-foreground">
            <div>
              <p className="font-medium text-foreground">Business Name</p>
              <p>{SITE_CONFIG.legalName}</p>
            </div>
            <div>
              <p className="font-medium text-foreground">Customer Support Email</p>
              <p>
                <a
                  href={`mailto:${SITE_CONFIG.supportEmail}`}
                  className="text-foreground underline underline-offset-4"
                >
                  {SITE_CONFIG.supportEmail}
                </a>
              </p>
            </div>
            {SITE_CONFIG.businessAddress && (
              <div>
                <p className="font-medium text-foreground">Business Address</p>
                <p>{SITE_CONFIG.businessAddress}</p>
              </div>
            )}
            <div>
              <p className="font-medium text-foreground">Support Availability</p>
              <p>{SITE_CONFIG.supportHours}</p>
            </div>
            <div className="border-t pt-4 space-y-1">
              <p className="font-medium text-foreground">Existing Customer?</p>
              <p>
                Signed-in users can open tracked tickets in the{" "}
                <Link
                  href="/dashboard/support"
                  className="text-foreground underline underline-offset-4"
                >
                  Dashboard Support Portal
                </Link>{" "}
                or browse the{" "}
                <Link href="/help" className="text-foreground underline underline-offset-4">
                  Help Center
                </Link>
                .
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="md:col-span-3">
          <CardHeader>
            <CardTitle className="text-base">Send a Message</CardTitle>
            <CardDescription>
              We reply to your email address. Never paste storage access keys or passwords here.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ContactForm />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
