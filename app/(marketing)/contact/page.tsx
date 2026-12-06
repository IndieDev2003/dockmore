import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Contact",
};

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-14 sm:px-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">Contact DockMore</CardTitle>
          <CardDescription>
            Questions about subscriptions, BYOS security, or provider support?
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-muted-foreground">
          <p>
            Support &amp; Security inquiries: <strong>support@dockmore.example</strong>
          </p>
          <p>
            Before reaching out about billing or connection permissions, you can review the{" "}
            <Link href="/docs" className="text-foreground underline underline-offset-4">
              Documentation &amp; FAQ
            </Link>
            .
          </p>
          <Button variant="outline" render={<Link href="/dashboard" />}>
            Go to Workspace
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
