"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Download, FileText, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { apiFetch } from "@/lib/api/client";
import { formatBytes, getPreviewKind } from "@/lib/utils/format";
// import Image from "next/image";

export interface PreviewTargetFile {
  connectionId: string;
  connectionName: string;
  providerFileId: string;
  name: string;
  mimeType?: string;
  size?: number;
}

interface PreviewResponse {
  mode: "presigned_url" | "stream";
  url: string;
  name: string;
  mimeType?: string;
  size?: number;
}

export function FilePreviewDialog({
  file,
  onClose,
}: {
  file: PreviewTargetFile | null;
  onClose: () => void;
}) {
  const [textContent, setTextContent] = useState<string | null>(null);
  const [textError, setTextError] = useState<string | null>(null);

  const kind = file ? getPreviewKind(file.mimeType, file.name) : "unsupported";

  const previewQuery = useQuery({
    queryKey: ["file-preview", file?.connectionId, file?.providerFileId],
    enabled: Boolean(file) && kind !== "unsupported",
    queryFn: () => {
      if (!file) throw new Error("No file selected");
      return apiFetch<PreviewResponse>(
        `/api/v1/files/${encodeURIComponent(file.providerFileId)}/preview?connectionId=${encodeURIComponent(file.connectionId)}`,
      );
    },
    staleTime: 60_000,
  });

  useEffect(() => {
    setTextContent(null);
    setTextError(null);
    if (!file || kind !== "text" || !previewQuery.data?.url) return;

    const controller = new AbortController();
    fetch(previewQuery.data.url, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error("Unable to fetch file content for text preview");
        return res.text();
      })
      .then((text) => {
        setTextContent(text.slice(0, 200_000));
      })
      .catch((err) => {
        if ((err as { name?: string })?.name !== "AbortError") {
          setTextError(
            "Text preview could not be loaded (CORS or network restriction). Download instead.",
          );
        }
      });

    return () => controller.abort();
  }, [file, kind, previewQuery.data?.url]);

  const downloadHref = file
    ? `/api/v1/files/${encodeURIComponent(file.providerFileId)}/download?connectionId=${encodeURIComponent(file.connectionId)}`
    : "#";

  return (
    <Dialog open={Boolean(file)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="truncate pr-8">{file?.name}</DialogTitle>
          <DialogDescription>
            {file?.connectionName} · {file?.mimeType ?? "Unknown type"} · {formatBytes(file?.size)}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-64 flex items-center justify-center rounded-lg border bg-muted/30 p-3">
          {kind === "unsupported" ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center">
              <FileText className="size-10 text-muted-foreground" />
              <p className="text-sm font-medium">Preview not available for this format</p>
              <p className="max-w-sm text-xs text-muted-foreground">
                Supported inline previews: images, PDFs, text files, audio, and video. Download the
                file to open it locally.
              </p>
            </div>
          ) : previewQuery.isLoading ? (
            <div className="flex items-center gap-2 py-12 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Loading secure preview...
            </div>
          ) : previewQuery.isError || !previewQuery.data?.url ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center text-destructive">
              <AlertTriangle className="size-6" />
              <p className="text-sm">Could not load preview for this file.</p>
            </div>
          ) : kind === "image" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewQuery.data.url}
              alt={file?.name ?? "Image preview"}
              className="max-h-[60vh] max-w-full rounded object-contain"
            />
          ) : kind === "pdf" ? (
            <iframe
              src={previewQuery.data.url}
              title={file?.name ?? "PDF preview"}
              className="h-[60vh] w-full rounded border-0"
            />
          ) : kind === "audio" ? (
            <audio controls src={previewQuery.data.url} className="w-full max-w-md">
              <track kind="captions" />
            </audio>
          ) : kind === "video" ? (
            <video controls src={previewQuery.data.url} className="max-h-[60vh] max-w-full rounded">
              <track kind="captions" />
            </video>
          ) : textError ? (
            <p className="text-sm text-muted-foreground">{textError}</p>
          ) : textContent === null ? (
            <div className="flex items-center gap-2 py-12 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Reading text content...
            </div>
          ) : (
            <ScrollArea className="h-[55vh] w-full">
              <pre className="whitespace-pre-wrap break-words p-2 font-mono text-xs">
                {textContent}
              </pre>
            </ScrollArea>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button render={<a href={downloadHref} download />}>
            <Download className="size-4" />
            Download
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
