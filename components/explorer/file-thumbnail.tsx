"use client";

import {
  File,
  FileArchive,
  FileAudio,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Folder,
} from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { getPreviewKind } from "@/lib/utils/format";
import {
  canRenderImageThumbnail,
  getFileExtensionLabel,
  getFileThumbnailApiUrl,
  type ThumbnailFileDescriptor,
} from "@/lib/utils/thumbnail";

const SPREADSHEET_EXTS = new Set(["csv", "xls", "xlsx", "ods", "tsv"]);
const ARCHIVE_EXTS = new Set(["zip", "rar", "7z", "tar", "gz", "tgz", "bz2"]);
const CODE_EXTS = new Set([
  "ts",
  "tsx",
  "js",
  "jsx",
  "mjs",
  "cjs",
  "json",
  "css",
  "scss",
  "html",
  "xml",
  "yml",
  "yaml",
  "sql",
  "py",
  "go",
  "rs",
  "sh",
]);

interface TileAppearance {
  Icon: typeof File;
  bgClass: string;
  iconClass: string;
  badgeClass: string;
}

function getTileAppearance(
  file: Pick<ThumbnailFileDescriptor, "isFolder" | "mimeType" | "name">,
): TileAppearance {
  if (file.isFolder) {
    return {
      Icon: Folder,
      bgClass: "bg-amber-500/10 dark:bg-amber-500/15",
      iconClass: "text-amber-500 fill-amber-500/20",
      badgeClass: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
    };
  }

  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const mime = (file.mimeType ?? "").toLowerCase();
  const kind = getPreviewKind(file.mimeType, file.name);

  if (kind === "image") {
    return {
      Icon: FileImage,
      bgClass: "bg-sky-500/10 dark:bg-sky-500/15",
      iconClass: "text-sky-500",
      badgeClass: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
    };
  }
  if (kind === "video") {
    return {
      Icon: FileVideo,
      bgClass: "bg-purple-500/10 dark:bg-purple-500/15",
      iconClass: "text-purple-500",
      badgeClass: "bg-purple-500/15 text-purple-700 dark:text-purple-300",
    };
  }
  if (kind === "audio") {
    return {
      Icon: FileAudio,
      bgClass: "bg-emerald-500/10 dark:bg-emerald-500/15",
      iconClass: "text-emerald-500",
      badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    };
  }
  if (kind === "pdf") {
    return {
      Icon: FileText,
      bgClass: "bg-rose-500/10 dark:bg-rose-500/15",
      iconClass: "text-rose-500",
      badgeClass: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
    };
  }
  if (SPREADSHEET_EXTS.has(ext) || mime === "application/vnd.google-apps.spreadsheet") {
    return {
      Icon: FileSpreadsheet,
      bgClass: "bg-green-500/10 dark:bg-green-500/15",
      iconClass: "text-green-600 dark:text-green-400",
      badgeClass: "bg-green-500/15 text-green-700 dark:text-green-300",
    };
  }
  if (ARCHIVE_EXTS.has(ext) || mime.includes("zip") || mime.includes("tar")) {
    return {
      Icon: FileArchive,
      bgClass: "bg-orange-500/10 dark:bg-orange-500/15",
      iconClass: "text-orange-500",
      badgeClass: "bg-orange-500/15 text-orange-700 dark:text-orange-300",
    };
  }
  if (CODE_EXTS.has(ext)) {
    return {
      Icon: FileCode2,
      bgClass: "bg-blue-500/10 dark:bg-blue-500/15",
      iconClass: "text-blue-500",
      badgeClass: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
    };
  }
  if (kind === "text" || mime === "application/vnd.google-apps.document") {
    return {
      Icon: FileText,
      bgClass: "bg-blue-500/10 dark:bg-blue-500/15",
      iconClass: "text-blue-500",
      badgeClass: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
    };
  }

  return {
    Icon: File,
    bgClass: "bg-muted/60",
    iconClass: "text-muted-foreground",
    badgeClass: "bg-muted text-muted-foreground",
  };
}

export function FileThumbnail({
  file,
  variant = "list",
  className,
}: {
  file: ThumbnailFileDescriptor;
  variant?: "list" | "grid" | "detail";
  className?: string;
}) {
  const shouldFetchImage = canRenderImageThumbnail(file);
  const versionTag = file.etag || file.modifiedAt;
  const thumbnailSrc = shouldFetchImage
    ? getFileThumbnailApiUrl(file.connectionId, file.providerFileId, versionTag)
    : null;

  const [imgState, setImgState] = useState<{
    src: string | null;
    status: "loading" | "loaded" | "error";
  }>({ src: thumbnailSrc, status: "loading" });

  const currentStatus = imgState.src === thumbnailSrc ? imgState.status : "loading";
  const showImage = Boolean(thumbnailSrc) && currentStatus !== "error";
  const isLoaded = showImage && currentStatus === "loaded";

  const { Icon, bgClass, iconClass, badgeClass } = getTileAppearance(file);
  const extLabel = file.isFolder ? null : getFileExtensionLabel(file.name, file.mimeType);

  const containerClass =
    variant === "list"
      ? "size-9 shrink-0 rounded-md border"
      : variant === "detail"
        ? "h-44 w-full rounded-lg border"
        : "h-36 w-full rounded-md border";

  return (
    <div
      className={cn(
        "relative flex items-center justify-center overflow-hidden select-none",
        bgClass,
        containerClass,
        className,
      )}
    >
      {/* Styled fallback tile visible for non-images, while loading, or on error */}
      {!isLoaded && (
        <div
          className={cn(
            "flex flex-col items-center justify-center gap-1.5",
            showImage && currentStatus === "loading" && "animate-pulse",
          )}
        >
          <Icon
            className={cn(
              iconClass,
              variant === "list" ? "size-4" : variant === "detail" ? "size-11" : "size-10",
            )}
          />
          {variant !== "list" && extLabel && (
            <span
              className={cn(
                "rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-wider uppercase",
                badgeClass,
              )}
            >
              {extLabel}
            </span>
          )}
        </div>
      )}

      {showImage && thumbnailSrc && (
        // biome-ignore lint/performance/noImgElement: authenticated dynamic storage thumbnail
        <img
          key={thumbnailSrc}
          src={thumbnailSrc}
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={() => setImgState({ src: thumbnailSrc, status: "loaded" })}
          onError={() => setImgState({ src: thumbnailSrc, status: "error" })}
          className={cn(
            "absolute inset-0 h-full w-full transition-opacity duration-200",
            variant === "detail" ? "object-contain p-1" : "object-cover",
            variant === "grid" && "transition-transform duration-200 group-hover:scale-[1.02]",
            isLoaded ? "opacity-100" : "opacity-0",
          )}
        />
      )}
    </div>
  );
}
