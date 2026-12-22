import type { Metadata } from "next";
import { Suspense } from "react";
import { type FavoriteItem, FavoritesView } from "@/components/favorites/favorites-view";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageTenantContext } from "@/lib/authorization/tenant";
import { toClientJson } from "@/lib/serialization";
import { listFavorites } from "@/modules/favorites/favorites.service";

export const metadata: Metadata = {
  title: "Favorites",
};

async function FavoritesContent() {
  const ctx = await requirePageTenantContext();
  const items = await listFavorites(ctx.workspaceId);
  return <FavoritesView initialItems={toClientJson<FavoriteItem[]>(items)} />;
}

export default function FavoritesPage() {
  return (
    <Suspense fallback={<Skeleton className="h-72 w-full rounded-xl" />}>
      <FavoritesContent />
    </Suspense>
  );
}
