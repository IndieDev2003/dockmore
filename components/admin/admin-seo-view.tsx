"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe, Plus, Save, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api/client";

interface SEOSettingsData {
  defaultTitle: string;
  defaultDescription: string;
  defaultOgImage: string | null;
  canonicalBaseUrl: string;
  allowIndexing: boolean;
  customRobotsRules: string;
  redirects: { from: string; to: string; permanent: boolean }[];
  gatewayOnboardingStatus: {
    stripe: "not_started" | "in_review" | "active";
    razorpay: "not_started" | "in_review" | "active";
  };
}

interface FAQRow {
  id: string;
  question: string;
  answer: string;
  category: string;
  order: number;
  published: boolean;
}

export function AdminSEOView() {
  const queryClient = useQueryClient();

  const seoQuery = useQuery({
    queryKey: ["admin-seo"],
    queryFn: () => apiFetch<{ settings: SEOSettingsData }>("/api/v1/admin/seo"),
  });

  const faqsQuery = useQuery({
    queryKey: ["admin-faqs"],
    queryFn: () => apiFetch<{ faqs: FAQRow[] }>("/api/v1/admin/seo/faqs"),
  });

  const [defaultTitle, setDefaultTitle] = useState("");
  const [defaultDescription, setDefaultDescription] = useState("");
  const [canonicalBaseUrl, setCanonicalBaseUrl] = useState("");
  const [allowIndexing, setAllowIndexing] = useState(true);
  const [stripeStatus, setStripeStatus] = useState<"not_started" | "in_review" | "active">(
    "not_started",
  );
  const [razorpayStatus, setRazorpayStatus] = useState<"not_started" | "in_review" | "active">(
    "not_started",
  );
  const [redirects, setRedirects] = useState<{ from: string; to: string; permanent: boolean }[]>(
    [],
  );
  const [newFrom, setNewFrom] = useState("");
  const [newTo, setNewTo] = useState("");

  // FAQ form
  const [faqQuestion, setFaqQuestion] = useState("");
  const [faqAnswer, setFaqAnswer] = useState("");
  const [faqCategory, setFaqCategory] = useState("BYOS & Storage");

  useEffect(() => {
    const s = seoQuery.data?.settings;
    if (!s) return;
    setDefaultTitle(s.defaultTitle);
    setDefaultDescription(s.defaultDescription);
    setCanonicalBaseUrl(s.canonicalBaseUrl);
    setAllowIndexing(s.allowIndexing);
    setStripeStatus(s.gatewayOnboardingStatus.stripe);
    setRazorpayStatus(s.gatewayOnboardingStatus.razorpay);
    setRedirects(s.redirects ?? []);
  }, [seoQuery.data]);

  const saveSeoMutation = useMutation({
    mutationFn: () =>
      apiFetch("/api/v1/admin/seo", {
        method: "PATCH",
        body: JSON.stringify({
          defaultTitle,
          defaultDescription,
          canonicalBaseUrl,
          allowIndexing,
          redirects,
          gatewayOnboardingStatus: {
            stripe: stripeStatus,
            razorpay: razorpayStatus,
          },
        }),
      }),
    onSuccess: () => {
      toast.success("SEO & gateway settings saved");
      void queryClient.invalidateQueries({ queryKey: ["admin-seo"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Save failed"),
  });

  const addFaqMutation = useMutation({
    mutationFn: () =>
      apiFetch("/api/v1/admin/seo/faqs", {
        method: "POST",
        body: JSON.stringify({
          question: faqQuestion,
          answer: faqAnswer,
          category: faqCategory,
          published: true,
        }),
      }),
    onSuccess: () => {
      toast.success("FAQ added");
      setFaqQuestion("");
      setFaqAnswer("");
      void queryClient.invalidateQueries({ queryKey: ["admin-faqs"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to save FAQ"),
  });

  const deleteFaqMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/v1/admin/seo/faqs?id=${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("FAQ deleted");
      void queryClient.invalidateQueries({ queryKey: ["admin-faqs"] });
    },
  });

  const faqs = faqsQuery.data?.faqs ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <Globe className="size-5 text-primary" />
          SEO, Redirects &amp; Public FAQs
        </h1>
        <p className="text-sm text-muted-foreground">
          Configure site-wide SEO defaults, payment gateway onboarding status, redirects, and public
          FAQ items. Private dashboard and admin routes remain permanently excluded from indexing.
        </p>
      </div>

      {seoQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Global SEO &amp; Gateway Compliance State</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1">
                <Label>Default Site Title</Label>
                <Input value={defaultTitle} onChange={(e) => setDefaultTitle(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Canonical Base URL</Label>
                <Input
                  value={canonicalBaseUrl}
                  onChange={(e) => setCanonicalBaseUrl(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Default Meta Description</Label>
              <Textarea
                rows={2}
                value={defaultDescription}
                onChange={(e) => setDefaultDescription(e.target.value)}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Stripe Onboarding Status</Label>
                <Select
                  value={stripeStatus}
                  onValueChange={(v) =>
                    setStripeStatus((v as typeof stripeStatus) ?? "not_started")
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="not_started">Not Started</SelectItem>
                    <SelectItem value="in_review">In Review</SelectItem>
                    <SelectItem value="active">Active</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Razorpay Onboarding Status</Label>
                <Select
                  value={razorpayStatus}
                  onValueChange={(v) =>
                    setRazorpayStatus((v as typeof razorpayStatus) ?? "not_started")
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="not_started">Not Started</SelectItem>
                    <SelectItem value="in_review">In Review</SelectItem>
                    <SelectItem value="active">Active</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex items-center gap-2 text-sm">
              <Checkbox
                id="seo-allow-indexing"
                checked={allowIndexing}
                onCheckedChange={(v) => setAllowIndexing(Boolean(v))}
              />
              <Label htmlFor="seo-allow-indexing" className="text-sm font-normal">
                Allow search-engine indexing for public marketing &amp; blog routes
              </Label>
            </div>

            <div className="space-y-2 rounded-lg border p-3">
              <p className="text-xs font-semibold">Public Redirect Rules</p>
              {redirects.map((r, idx) => (
                <div key={`${r.from}->${r.to}`} className="flex items-center gap-2 text-xs">
                  <Badge variant="outline">{r.from}</Badge>
                  <span>&rarr;</span>
                  <Badge variant="secondary">{r.to}</Badge>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    onClick={() => setRedirects((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <Input
                  className="h-8 w-44 text-xs"
                  placeholder="/old-path"
                  value={newFrom}
                  onChange={(e) => setNewFrom(e.target.value)}
                />
                <Input
                  className="h-8 w-44 text-xs"
                  placeholder="/new-path"
                  value={newTo}
                  onChange={(e) => setNewTo(e.target.value)}
                />
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => {
                    if (!newFrom.startsWith("/") || !newTo.startsWith("/")) return;
                    setRedirects((prev) => [
                      ...prev,
                      { from: newFrom.trim(), to: newTo.trim(), permanent: true },
                    ]);
                    setNewFrom("");
                    setNewTo("");
                  }}
                >
                  <Plus className="size-3.5" />
                  Add Redirect
                </Button>
              </div>
            </div>

            <Button
              size="sm"
              disabled={saveSeoMutation.isPending}
              onClick={() => saveSeoMutation.mutate()}
            >
              <Save className="size-3.5" />
              Save SEO Settings
            </Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Public FAQ Items ({faqs.length})</CardTitle>
          <CardDescription>
            Custom FAQs override the built-in default FAQ list on /faq when published.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-3">
            <div className="space-y-1 md:col-span-2">
              <Label>Question</Label>
              <Input
                value={faqQuestion}
                onChange={(e) => setFaqQuestion(e.target.value)}
                placeholder="e.g. How are Cloudflare R2 keys encrypted?"
              />
            </div>
            <div className="space-y-1">
              <Label>Category</Label>
              <Input value={faqCategory} onChange={(e) => setFaqCategory(e.target.value)} />
            </div>
            <div className="space-y-1 md:col-span-3">
              <Label>Answer</Label>
              <Textarea rows={2} value={faqAnswer} onChange={(e) => setFaqAnswer(e.target.value)} />
            </div>
            <div>
              <Button
                size="sm"
                disabled={
                  addFaqMutation.isPending ||
                  faqQuestion.trim().length < 3 ||
                  faqAnswer.trim().length < 5
                }
                onClick={() => addFaqMutation.mutate()}
              >
                <Plus className="size-3.5" />
                Add FAQ
              </Button>
            </div>
          </div>

          <div className="space-y-2 border-t pt-4">
            {faqs.map((faq) => (
              <div
                key={faq.id}
                className="flex items-start justify-between gap-3 rounded-lg border p-3 text-xs"
              >
                <div>
                  <Badge variant="outline" className="mb-1 text-[10px]">
                    {faq.category}
                  </Badge>
                  <p className="font-medium text-foreground">{faq.question}</p>
                  <p className="mt-1 text-muted-foreground">{faq.answer}</p>
                </div>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  onClick={() => deleteFaqMutation.mutate(faq.id)}
                >
                  <Trash2 className="size-3.5 text-destructive" />
                </Button>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
