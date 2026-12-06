import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Service",
};

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-14 sm:px-6 text-sm leading-relaxed text-muted-foreground">
      <h1 className="text-3xl font-bold tracking-tight text-foreground">Terms of Service</h1>
      <p>
        By using DockMore, you agree to use the platform in compliance with applicable laws and the
        terms of your connected third-party cloud storage providers.
      </p>
      <h2 className="text-lg font-semibold text-foreground">Bring Your Own Storage</h2>
      <p>
        DockMore subscriptions grant access to DockMore&apos;s management software, metadata
        indexing, and cross-cloud transfer processing subject to published plan limits. Storage
        capacity, availability, retention, and provider bandwidth fees are solely between you and
        your chosen storage providers.
      </p>
      <h2 className="text-lg font-semibold text-foreground">Transfers &amp; Availability</h2>
      <p>
        While DockMore performs destination verification before deleting source files during move
        operations, third-party API rate limits, network interruptions, and provider outages may
        affect transfer completion.
      </p>
    </div>
  );
}
