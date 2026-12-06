import type { Metadata } from "next";
import { Suspense } from "react";
import { ExplorerView } from "@/components/explorer/explorer-view";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = {
  title: "Explorer",
};

export default function ExplorerPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
      <ExplorerView />
    </Suspense>
  );
}
