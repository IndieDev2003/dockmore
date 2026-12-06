import type { Metadata } from "next";
import { PricingCards } from "@/components/marketing/pricing-cards";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { listDefaultPlans } from "@/config/plans";

export const metadata: Metadata = {
  title: "Pricing",
};

export default function PricingPage() {
  const plans = listDefaultPlans();

  return (
    <div className="mx-auto max-w-6xl space-y-14 px-4 py-14 sm:px-6">
      <div className="mx-auto max-w-2xl text-center space-y-3">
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
    </div>
  );
}
