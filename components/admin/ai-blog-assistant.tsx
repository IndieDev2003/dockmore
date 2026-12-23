"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { Bot, Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api/client";
import { DEFAULT_WORKERS_AI_ALLOWED_MODELS } from "@/providers/ai/contracts";

const MODEL_LABELS: Record<string, string> = {
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast": "Llama 3.3 70B Instruct",
  "@cf/meta/llama-3.1-8b-instruct-fast": "Llama 3.1 8B Instruct Fast",
  "@cf/meta/llama-3.1-8b-instruct": "Llama 3.1 8B Instruct",
  "@cf/qwen/qwen2.5-coder-32b-instruct": "Qwen 2.5 Coder 32B",
  "@cf/mistralai/mistral-small-3.1-24b-instruct": "Mistral Small 3.1 24B",
  "@cf/google/gemma-3-12b-it": "Gemma 3 12B",
  "@cf/google/gemma-4-26b-a4b-it": "Gemma 4 26B A4B",
};

function getModelLabel(modelId: string): string {
  return MODEL_LABELS[modelId] ?? modelId;
}

interface AIBlogAssistantProps {
  blogPostId: string | null;
  currentTitle: string;
  currentHtml: string;
  onApplyDraftHtml: (html: string) => void;
  onApplySeoSuggestion: (seo: {
    seoTitle?: string;
    metaDescription?: string;
    focusKeyword?: string;
    suggestedSlug?: string;
    relatedKeywords?: string[];
  }) => void;
}

export function AIBlogAssistant({
  blogPostId,
  currentTitle,
  currentHtml,
  onApplyDraftHtml,
  onApplySeoSuggestion,
}: AIBlogAssistantProps) {
  const [operation, setOperation] = useState<
    "outline" | "draft" | "expand" | "rewrite" | "seo" | "faq" | "technical_doc"
  >("outline");
  const [model, setModel] = useState("default");
  const [topic, setTopic] = useState(currentTitle || "");
  const [keywords, setKeywords] = useState("");
  const [instructions, setInstructions] = useState("");
  const [lastOutput, setLastOutput] = useState("");

  const aiSettingsQuery = useQuery({
    queryKey: ["admin-ai-settings"],
    queryFn: () =>
      apiFetch<{
        settings: {
          defaultModel: string;
          allowedModels: string[];
        };
      }>("/api/v1/admin/ai/settings"),
  });

  const allowedModels = aiSettingsQuery.data?.settings.allowedModels?.length
    ? aiSettingsQuery.data.settings.allowedModels
    : [...DEFAULT_WORKERS_AI_ALLOWED_MODELS];
  const serverDefaultModel = aiSettingsQuery.data?.settings.defaultModel;

  const generateMutation = useMutation({
    mutationFn: () =>
      apiFetch<{
        generation: {
          id: string;
          outputText: string;
          inputTokens: number;
          outputTokens: number;
          estimatedCostUsd: number;
        };
      }>("/api/v1/admin/ai/generate", {
        method: "POST",
        body: JSON.stringify({
          operation,
          provider: "cloudflare_workers_ai",
          ...(model !== "default" ? { model } : {}),
          topic: topic.trim() || currentTitle || "DockMore cloud storage workflow",
          keywords,
          instructions:
            instructions.trim() ||
            (operation === "seo" || operation === "rewrite" ? currentHtml.slice(0, 2000) : ""),
          blogPostId,
        }),
      }),
    onSuccess: (res) => {
      setLastOutput(res.generation.outputText);
      toast.success(
        `Draft generated (${res.generation.outputTokens} tokens · ~$${res.generation.estimatedCostUsd.toFixed(4)}). Review before inserting.`,
      );
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "AI generation failed"),
  });

  function handleInsert() {
    if (!lastOutput) return;
    if (operation === "seo") {
      try {
        const cleaned = lastOutput
          .replace(/^```json\s*/i, "")
          .replace(/```$/i, "")
          .trim();
        const parsed = JSON.parse(cleaned) as {
          seoTitle?: string;
          metaDescription?: string;
          focusKeyword?: string;
          suggestedSlug?: string;
          relatedKeywords?: string[];
        };
        onApplySeoSuggestion(parsed);
        toast.success("SEO suggestions applied to draft fields");
      } catch {
        toast.error("Could not parse JSON SEO output; copy manually from preview below.");
      }
      return;
    }

    onApplyDraftHtml(lastOutput);
    toast.success("Inserted into editor as draft (requires human review to publish)");
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <Bot className="size-4 text-primary" />
          AI Editorial Assistant
        </CardTitle>
        <CardDescription className="text-xs">
          Generates outlines, drafts, and SEO suggestions for human review. Never publishes
          automatically.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-xs">
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label>Action</Label>
            <Select
              value={operation}
              onValueChange={(v) => setOperation((v as typeof operation) ?? "outline")}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="outline">Outline</SelectItem>
                <SelectItem value="draft">Full Draft</SelectItem>
                <SelectItem value="expand">Expand Section</SelectItem>
                <SelectItem value="rewrite">Rewrite Clarity</SelectItem>
                <SelectItem value="seo">SEO Metadata</SelectItem>
                <SelectItem value="faq">FAQ Block</SelectItem>
                <SelectItem value="technical_doc">Technical Tutorial</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Workers AI Model</Label>
            <Select value={model} onValueChange={(v) => setModel(v ?? "default")}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="default">
                  {serverDefaultModel
                    ? `Server default (${getModelLabel(serverDefaultModel)})`
                    : "Server default"}
                </SelectItem>
                {allowedModels.map((modelId) => (
                  <SelectItem key={modelId} value={modelId}>
                    {getModelLabel(modelId)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-1">
          <Label>Topic</Label>
          <Input
            className="h-8 text-xs"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder={currentTitle || "e.g. Moving buckets from S3 to Cloudflare R2"}
          />
        </div>

        <div className="space-y-1">
          <Label>Keywords (optional)</Label>
          <Input
            className="h-8 text-xs"
            value={keywords}
            onChange={(e) => setKeywords(e.target.value)}
            placeholder="cloudflare r2, s3 transfer, byos"
          />
        </div>

        <div className="space-y-1">
          <Label>Instructions / Notes</Label>
          <Textarea
            rows={3}
            className="text-xs"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="Target audience, outline points, or section to rewrite..."
          />
        </div>

        <Button
          type="button"
          size="sm"
          className="w-full"
          disabled={generateMutation.isPending}
          onClick={() => generateMutation.mutate()}
        >
          <Sparkles className="size-3.5" />
          {generateMutation.isPending ? "Generating..." : "Generate Assist"}
        </Button>

        {lastOutput && (
          <div className="space-y-2 border-t pt-3">
            <div className="max-h-48 overflow-y-auto rounded border bg-muted/20 p-2 font-mono text-[11px] whitespace-pre-wrap">
              {lastOutput}
            </div>
            <Button
              type="button"
              variant="secondary"
              size="xs"
              className="w-full"
              onClick={handleInsert}
            >
              {operation === "seo" ? "Apply SEO Suggestions" : "Insert into Draft Editor"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
