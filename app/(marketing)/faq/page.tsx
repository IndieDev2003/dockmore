import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SeoBreadcrumbs } from "@/components/seo/breadcrumbs";
import { JsonLd } from "@/components/seo/json-ld";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { buildFAQPageJsonLd } from "@/lib/seo/structured-data";
import { listPublicFAQs } from "@/modules/seo/seo.service";

export const metadata: Metadata = buildPageMetadata({
  title: "Frequently Asked Questions",
  description:
    "Answers about DockMore's Bring Your Own Storage (BYOS) model, supported providers, security, cross-cloud transfers, billing, refunds, and cancellation.",
  path: "/faq",
});

async function FAQListSection() {
  const faqs = await listPublicFAQs();

  return (
    <>
      <JsonLd data={buildFAQPageJsonLd(faqs)} />
      <section aria-label="Frequently asked questions" className="space-y-3">
        {faqs.map((faq) => (
          <details
            key={faq.id}
            className="group rounded-lg border bg-card px-5 py-4 text-sm transition-colors open:bg-muted/20"
          >
            <summary className="cursor-pointer list-none font-medium text-foreground flex items-center justify-between gap-4">
              <span>{faq.question}</span>
              <span className="text-xs text-muted-foreground shrink-0">{faq.category}</span>
            </summary>
            <p className="mt-3 leading-relaxed text-muted-foreground">{faq.answer}</p>
          </details>
        ))}
      </section>
    </>
  );
}

export default function FAQPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-10 px-4 py-14 sm:px-6">
      <SeoBreadcrumbs
        items={[
          { name: "Home", path: "/" },
          { name: "FAQ", path: "/faq" },
        ]}
      />

      <header className="space-y-3">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          Frequently Asked Questions
        </h1>
        <p className="text-muted-foreground">
          Clear answers on how DockMore manages your connected storage without selling storage
          capacity.
        </p>
      </header>

      <Suspense
        fallback={
          <div className="space-y-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        }
      >
        <FAQListSection />
      </Suspense>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-muted/20 p-6">
        <div>
          <h2 className="text-base font-semibold">Still need help?</h2>
          <p className="text-sm text-muted-foreground">
            Explore our knowledge base or contact DockMore support directly.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" render={<Link href="/help" />}>
            Help Center
          </Button>
          <Button render={<Link href="/support" />}>Contact Support</Button>
        </div>
      </div>
    </div>
  );
}
