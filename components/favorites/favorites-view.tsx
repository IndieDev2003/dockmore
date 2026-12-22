"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileText, Folder, Star } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { apiFetch } from "@/lib/api/client";
import { formatBytes, formatRelativeDate, getProviderLabel } from "@/lib/utils/format";

export interface FavoriteItem {
  id: string;
  connectionId: string;
  connectionName: string;
  provider: string;
  providerPreset?: string;
  providerFileId: string;
  name: string;
  isFolder: boolean;
  mimeType?: string;
  size?: number;
  parentId?: string;
  favoritedAt: string;
}

export function FavoritesView({ initialItems }: { initialItems?: FavoriteItem[] }) {
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["favorites"],
    queryFn: () => apiFetch<{ items: FavoriteItem[] }>("/api/v1/favorites"),
    initialData: initialItems ? { items: initialItems } : undefined,
  });

  const removeMutation = useMutation({
    mutationFn: (item: FavoriteItem) =>
      apiFetch("/api/v1/favorites", {
        method: "POST",
        body: JSON.stringify({
          connectionId: item.connectionId,
          providerFileId: item.providerFileId,
          name: item.name,
          isFolder: item.isFolder,
        }),
      }),
    onSuccess: () => {
      toast.success("Removed from favorites");
      void queryClient.invalidateQueries({ queryKey: ["favorites"] });
    },
  });

  const items = data?.items ?? [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Favorites</h1>
        <p className="text-sm text-muted-foreground">
          Pinned files and folders stored as DockMore metadata (provider files are not modified).
        </p>
      </div>

      {isLoading ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : items.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-14 text-center">
            <Star className="mx-auto mb-2 size-8 text-muted-foreground" />
            <p className="text-sm font-medium">No favorites yet</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Click the star icon on any file or folder in the Explorer to pin it here.
            </p>
          </CardContent>
        </Card>
      ) : (
        <section aria-label="Favorite files" className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Storage</TableHead>
                <TableHead>Size</TableHead>
                <TableHead>Pinned</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      {item.isFolder ? (
                        <Folder className="size-4 text-amber-500" />
                      ) : (
                        <FileText className="size-4 text-muted-foreground" />
                      )}
                      <span className="font-medium">{item.name}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="font-normal">
                      {item.connectionName} ({getProviderLabel(item.provider, item.providerPreset)})
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {item.isFolder ? "—" : formatBytes(item.size)}
                  </TableCell>
                  <TableCell className="text-muted-foreground" suppressHydrationWarning>
                    {formatRelativeDate(item.favoritedAt)}
                  </TableCell>
                  <TableCell className="text-right space-x-1">
                    {item.isFolder ? (
                      <Button
                        variant="ghost"
                        size="xs"
                        render={
                          <Link
                            href={`/explorer?connectionId=${encodeURIComponent(item.connectionId)}&parentId=${encodeURIComponent(item.providerFileId)}`}
                          />
                        }
                      >
                        Open
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        size="xs"
                        render={
                          <a
                            href={`/api/v1/files/${encodeURIComponent(item.providerFileId)}/download?connectionId=${encodeURIComponent(item.connectionId)}`}
                            download
                          />
                        }
                      >
                        <Download className="size-3.5" />
                        Download
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => removeMutation.mutate(item)}
                      aria-label="Remove from favorites"
                    >
                      <Star className="size-3.5 fill-amber-400 text-amber-500" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      )}
    </div>
  );
}
