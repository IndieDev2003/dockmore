"use client";

import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api/client";

export function HelpFeedbackButtons({ slug }: { slug: string }) {
  const [voted, setVoted] = useState<"yes" | "no" | null>(null);
  const [pending, setPending] = useState(false);

  async function submitVote(helpful: boolean) {
    if (voted || pending) return;
    setPending(true);
    try {
      await apiFetch("/api/v1/help/feedback", {
        method: "POST",
        body: JSON.stringify({ slug, helpful }),
      });
      setVoted(helpful ? "yes" : "no");
      toast.success("Thanks for your feedback");
    } catch {
      toast.error("Could not record feedback right now");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/20 p-4 text-sm">
      <span className="font-medium text-foreground">Was this article helpful?</span>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant={voted === "yes" ? "default" : "outline"}
          size="xs"
          disabled={pending || voted !== null}
          onClick={() => submitVote(true)}
        >
          <ThumbsUp className="size-3.5" />
          Yes
        </Button>
        <Button
          type="button"
          variant={voted === "no" ? "default" : "outline"}
          size="xs"
          disabled={pending || voted !== null}
          onClick={() => submitVote(false)}
        >
          <ThumbsDown className="size-3.5" />
          No
        </Button>
      </div>
      {voted && <span className="text-xs text-muted-foreground">Feedback recorded.</span>}
    </div>
  );
}
