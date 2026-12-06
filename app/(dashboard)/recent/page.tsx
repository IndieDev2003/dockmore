import type { Metadata } from "next";
import { RecentView } from "@/components/recent/recent-view";

export const metadata: Metadata = {
  title: "Recent",
};

export default function RecentPage() {
  return <RecentView />;
}
