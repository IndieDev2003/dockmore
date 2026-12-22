"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarClock,
  CheckCircle2,
  Eye,
  FileText,
  History,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { AIBlogAssistant } from "@/components/admin/ai-blog-assistant";
import { TiptapEditor } from "@/components/blog/tiptap-editor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { formatDateTime } from "@/lib/utils/format";

interface BlogPostItem {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  contentJson: Record<string, unknown>;
  contentHtml: string;
  featuredImage: string | null;
  categoryIds: string[];
  tags: string[];
  status: "draft" | "in_review" | "scheduled" | "published" | "archived";
  aiAssisted: boolean;
  publishedAt: string | null;
  scheduledAt: string | null;
  seo: {
    title: string;
    description: string;
    canonicalUrl: string | null;
    focusKeyword: string | null;
    keywords: string[];
    ogTitle: string | null;
    ogDescription: string | null;
    ogImage: string | null;
    noIndex: boolean;
  };
  updatedAt: string;
}

interface CategoryItem {
  id: string;
  name: string;
  slug: string;
}

interface RevisionItem {
  id: string;
  version: number;
  title: string;
  changeSummary: string;
  createdAt: string;
}

export function AdminBlogsView() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [contentHtml, setContentHtml] = useState("<p></p>");
  const [contentJson, setContentJson] = useState<Record<string, unknown>>({
    type: "doc",
    content: [],
  });
  const [featuredImage, setFeaturedImage] = useState("");
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [tagsText, setTagsText] = useState("");
  const [seoTitle, setSeoTitle] = useState("");
  const [seoDescription, setSeoDescription] = useState("");
  const [focusKeyword, setFocusKeyword] = useState("");
  const [noIndex, setNoIndex] = useState(false);
  const [aiAssisted, setAiAssisted] = useState(false);

  const [newCategoryName, setNewCategoryName] = useState("");
  const [publishDialogOpen, setPublishDialogOpen] = useState(false);
  const [humanConfirmed, setHumanConfirmed] = useState(false);
  const [scheduledAt, setScheduledAt] = useState("");

  const postsQuery = useQuery({
    queryKey: ["admin-blogs", statusFilter],
    queryFn: () =>
      apiFetch<{ posts: BlogPostItem[] }>(
        `/api/v1/admin/blogs${statusFilter !== "all" ? `?status=${statusFilter}` : ""}`,
      ),
  });

  const categoriesQuery = useQuery({
    queryKey: ["admin-blog-categories"],
    queryFn: () => apiFetch<{ categories: CategoryItem[] }>("/api/v1/admin/blogs/categories"),
  });

  const revisionsQuery = useQuery({
    queryKey: ["admin-blog-revisions", editingId],
    enabled: Boolean(editingId),
    queryFn: () =>
      apiFetch<{ revisions: RevisionItem[] }>(`/api/v1/admin/blogs/${editingId}/revisions`),
  });

  function loadPostIntoEditor(post: BlogPostItem) {
    setIsCreating(false);
    setEditingId(post.id);
    setTitle(post.title);
    setSlug(post.slug);
    setExcerpt(post.excerpt);
    setContentHtml(post.contentHtml || "<p></p>");
    setContentJson(post.contentJson ?? { type: "doc", content: [] });
    setFeaturedImage(post.featuredImage ?? "");
    setSelectedCategoryIds(post.categoryIds ?? []);
    setTagsText((post.tags ?? []).join(", "));
    setSeoTitle(post.seo?.title ?? "");
    setSeoDescription(post.seo?.description ?? "");
    setFocusKeyword(post.seo?.focusKeyword ?? "");
    setNoIndex(Boolean(post.seo?.noIndex));
    setAiAssisted(Boolean(post.aiAssisted));
  }

  function startNewDraft() {
    setEditingId(null);
    setIsCreating(true);
    setTitle("");
    setSlug("");
    setExcerpt("");
    setContentHtml("<p></p>");
    setContentJson({ type: "doc", content: [] });
    setFeaturedImage("");
    setSelectedCategoryIds([]);
    setTagsText("");
    setSeoTitle("");
    setSeoDescription("");
    setFocusKeyword("");
    setNoIndex(false);
    setAiAssisted(false);
  }

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        title,
        slug: slug.trim() || undefined,
        excerpt,
        contentJson,
        contentHtml,
        featuredImage: featuredImage.trim() || null,
        categoryIds: selectedCategoryIds,
        tags: tagsText
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        aiAssisted,
        seo: {
          title: seoTitle,
          description: seoDescription,
          focusKeyword: focusKeyword.trim() || null,
          noIndex,
        },
      };

      if (editingId) {
        return apiFetch<{ post: BlogPostItem }>(`/api/v1/admin/blogs/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      }
      return apiFetch<{ post: BlogPostItem }>("/api/v1/admin/blogs", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    onSuccess: (res) => {
      toast.success("Blog draft saved");
      loadPostIntoEditor(res.post);
      void queryClient.invalidateQueries({ queryKey: ["admin-blogs"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-blog-revisions", res.post.id] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to save post"),
  });

  const publishActionMutation = useMutation({
    mutationFn: (params: {
      action: "submit_review" | "publish" | "schedule" | "unpublish" | "archive";
    }) =>
      apiFetch<{ post: BlogPostItem }>(`/api/v1/admin/blogs/${editingId}/publish`, {
        method: "POST",
        body: JSON.stringify({
          action: params.action,
          scheduledAt: params.action === "schedule" ? scheduledAt : null,
          humanConfirmed,
        }),
      }),
    onSuccess: (res) => {
      toast.success(`Post status updated to ${res.post.status}`);
      setPublishDialogOpen(false);
      setHumanConfirmed(false);
      loadPostIntoEditor(res.post);
      void queryClient.invalidateQueries({ queryKey: ["admin-blogs"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Status update failed"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/admin/blogs/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Post deleted");
      setEditingId(null);
      setIsCreating(false);
      void queryClient.invalidateQueries({ queryKey: ["admin-blogs"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Delete failed"),
  });

  const restoreRevMutation = useMutation({
    mutationFn: (revisionId: string) =>
      apiFetch<{ post: BlogPostItem }>(`/api/v1/admin/blogs/${editingId}/revisions`, {
        method: "POST",
        body: JSON.stringify({ revisionId }),
      }),
    onSuccess: (res) => {
      toast.success("Revision restored");
      loadPostIntoEditor(res.post);
      void queryClient.invalidateQueries({ queryKey: ["admin-blog-revisions", editingId] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Restore failed"),
  });

  const createCategoryMutation = useMutation({
    mutationFn: () =>
      apiFetch("/api/v1/admin/blogs/categories", {
        method: "POST",
        body: JSON.stringify({ name: newCategoryName }),
      }),
    onSuccess: () => {
      setNewCategoryName("");
      toast.success("Category created");
      void queryClient.invalidateQueries({ queryKey: ["admin-blog-categories"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to add category"),
  });

  const posts = postsQuery.data?.posts ?? [];
  const categories = categoriesQuery.data?.categories ?? [];
  const activePost = posts.find((p) => p.id === editingId) ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <FileText className="size-5 text-primary" />
            Blog CMS
          </h1>
          <p className="text-sm text-muted-foreground">
            Create, edit with Tiptap, review AI-assisted drafts, and publish only with explicit
            human approval.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v ?? "all")}>
            <SelectTrigger className="h-9 w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="draft">Draft</SelectItem>
              <SelectItem value="in_review">In Review</SelectItem>
              <SelectItem value="scheduled">Scheduled</SelectItem>
              <SelectItem value="published">Published</SelectItem>
              <SelectItem value="archived">Archived</SelectItem>
            </SelectContent>
          </Select>
          <Button size="sm" onClick={startNewDraft}>
            <Plus className="size-4" />
            New Post
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Post List */}
        <Card className="lg:col-span-3">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Articles ({posts.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {postsQuery.isLoading ? (
              <Skeleton className="h-48 w-full" />
            ) : posts.length === 0 ? (
              <p className="text-xs text-muted-foreground">No blog posts match this filter.</p>
            ) : (
              posts.map((post) => (
                <Button
                  key={post.id}
                  type="button"
                  variant="ghost"
                  onClick={() => loadPostIntoEditor(post)}
                  className={`h-auto w-full flex-col items-stretch justify-start gap-1 whitespace-normal rounded-lg border p-2.5 text-left text-xs font-normal ${
                    editingId === post.id ? "border-primary bg-accent/40" : "hover:bg-muted/40"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1">
                    <Badge variant="outline" className="text-[10px] capitalize">
                      {post.status.replace("_", " ")}
                    </Badge>
                    {post.aiAssisted && (
                      <Badge variant="secondary" className="text-[10px]">
                        AI-assisted
                      </Badge>
                    )}
                  </div>
                  <p className="truncate font-medium text-foreground">{post.title}</p>
                  <p className="truncate text-[11px] text-muted-foreground">/{post.slug}</p>
                </Button>
              ))
            )}
          </CardContent>
        </Card>

        {/* Main Editor */}
        <div className="space-y-6 lg:col-span-6">
          {!isCreating && !editingId ? (
            <Card>
              <CardContent className="flex h-72 flex-col items-center justify-center gap-3 text-center text-sm text-muted-foreground">
                <p>Select an article to edit or start a new draft.</p>
                <Button size="sm" onClick={startNewDraft}>
                  <Plus className="size-4" />
                  Create Draft
                </Button>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
                <div>
                  <CardTitle className="text-base">
                    {editingId ? "Edit Post" : "New Blog Draft"}
                  </CardTitle>
                  {activePost && (
                    <CardDescription className="text-xs">
                      Status: <strong>{activePost.status}</strong> · Updated{" "}
                      {formatDateTime(activePost.updatedAt)}
                    </CardDescription>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {activePost?.status === "published" && (
                    <Button
                      variant="outline"
                      size="xs"
                      render={<Link href={`/blogs/${activePost.slug}`} target="_blank" />}
                    >
                      <Eye className="size-3.5" />
                      View Live
                    </Button>
                  )}
                  <Button
                    size="xs"
                    onClick={() => saveMutation.mutate()}
                    disabled={saveMutation.isPending || title.trim().length < 2}
                  >
                    <Save className="size-3.5" />
                    {saveMutation.isPending ? "Saving..." : "Save Draft"}
                  </Button>
                  {editingId && (
                    <>
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => setPublishDialogOpen(true)}
                      >
                        <CheckCircle2 className="size-3.5" />
                        Publish / Status
                      </Button>
                      <Button
                        size="xs"
                        variant="destructive"
                        onClick={() => deleteMutation.mutate(editingId)}
                        disabled={deleteMutation.isPending}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="blog-title">Title</Label>
                    <Input
                      id="blog-title"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="How to connect Cloudflare R2 to DockMore"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="blog-slug">URL Slug</Label>
                    <Input
                      id="blog-slug"
                      value={slug}
                      onChange={(e) => setSlug(e.target.value)}
                      placeholder="auto-generated-from-title"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="blog-excerpt">Excerpt</Label>
                  <Textarea
                    id="blog-excerpt"
                    rows={2}
                    value={excerpt}
                    onChange={(e) => setExcerpt(e.target.value)}
                    placeholder="Concise summary for blog cards and RSS/SEO..."
                  />
                </div>

                <div className="space-y-1">
                  <Label>Content (Tiptap Rich Text)</Label>
                  <TiptapEditor
                    initialHtml={contentHtml}
                    onChange={({ json, html }) => {
                      setContentJson(json);
                      setContentHtml(html);
                    }}
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="blog-tags">Tags (comma-separated)</Label>
                    <Input
                      id="blog-tags"
                      value={tagsText}
                      onChange={(e) => setTagsText(e.target.value)}
                      placeholder="cloudflare-r2, byos, transfers"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="blog-image">Featured Image URL (HTTPS)</Label>
                    <Input
                      id="blog-image"
                      value={featuredImage}
                      onChange={(e) => setFeaturedImage(e.target.value)}
                      placeholder="https://..."
                    />
                  </div>
                </div>

                {/* Categories */}
                <div className="space-y-2 rounded-lg border p-3">
                  <Label className="text-xs font-semibold">Categories</Label>
                  <div className="flex flex-wrap gap-3">
                    {categories.map((cat) => {
                      const checked = selectedCategoryIds.includes(cat.id);
                      return (
                        <div key={cat.id} className="flex items-center gap-1.5 text-xs">
                          <Checkbox
                            id={`cat-${cat.id}`}
                            checked={checked}
                            onCheckedChange={(next) => {
                              setSelectedCategoryIds((prev) =>
                                next ? [...prev, cat.id] : prev.filter((id) => id !== cat.id),
                              );
                            }}
                          />
                          <Label htmlFor={`cat-${cat.id}`} className="text-xs font-normal">
                            {cat.name}
                          </Label>
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex gap-2 pt-1">
                    <Input
                      className="h-8 text-xs"
                      placeholder="New category name..."
                      value={newCategoryName}
                      onChange={(e) => setNewCategoryName(e.target.value)}
                    />
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={!newCategoryName.trim() || createCategoryMutation.isPending}
                      onClick={() => createCategoryMutation.mutate()}
                    >
                      Add
                    </Button>
                  </div>
                </div>

                {/* SEO Controls */}
                <div className="space-y-3 rounded-lg border p-3">
                  <p className="text-xs font-semibold">SEO Metadata</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label htmlFor="seo-title" className="text-xs">
                        SEO Title
                      </Label>
                      <Input
                        id="seo-title"
                        className="h-8 text-xs"
                        value={seoTitle}
                        onChange={(e) => setSeoTitle(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="seo-keyword" className="text-xs">
                        Focus Keyword
                      </Label>
                      <Input
                        id="seo-keyword"
                        className="h-8 text-xs"
                        value={focusKeyword}
                        onChange={(e) => setFocusKeyword(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="seo-desc" className="text-xs">
                      Meta Description
                    </Label>
                    <Textarea
                      id="seo-desc"
                      rows={2}
                      className="text-xs"
                      value={seoDescription}
                      onChange={(e) => setSeoDescription(e.target.value)}
                    />
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <Checkbox
                      id="seo-noindex"
                      checked={noIndex}
                      onCheckedChange={(next) => setNoIndex(Boolean(next))}
                    />
                    <Label htmlFor="seo-noindex" className="text-xs font-normal">
                      Exclude from search engine indexing (noindex)
                    </Label>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* AI Assistant & Revision History */}
        <div className="space-y-4 lg:col-span-3">
          <AIBlogAssistant
            blogPostId={editingId}
            currentTitle={title}
            currentHtml={contentHtml}
            onApplyDraftHtml={(html) => {
              setContentHtml((prev) => (prev && prev !== "<p></p>" ? `${prev}\n${html}` : html));
              setAiAssisted(true);
            }}
            onApplySeoSuggestion={(seo) => {
              if (seo.seoTitle) setSeoTitle(seo.seoTitle);
              if (seo.metaDescription) setSeoDescription(seo.metaDescription);
              if (seo.focusKeyword) setFocusKeyword(seo.focusKeyword);
              if (seo.suggestedSlug && !slug.trim()) setSlug(seo.suggestedSlug);
              if (seo.relatedKeywords?.length && !tagsText.trim()) {
                setTagsText(seo.relatedKeywords.join(", "));
              }
              setAiAssisted(true);
            }}
          />

          {editingId && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <History className="size-4" />
                  Revisions
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {(revisionsQuery.data?.revisions ?? []).map((rev) => (
                  <div
                    key={rev.id}
                    className="flex items-center justify-between gap-2 rounded border p-2"
                  >
                    <div className="min-w-0">
                      <p className="font-medium">v{rev.version}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {rev.changeSummary}
                      </p>
                    </div>
                    <Button
                      size="xs"
                      variant="ghost"
                      disabled={restoreRevMutation.isPending}
                      onClick={() => restoreRevMutation.mutate(rev.id)}
                    >
                      Restore
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Explicit Human Approval Dialog */}
      <Dialog open={publishDialogOpen} onOpenChange={setPublishDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Publication &amp; Review Workflow</DialogTitle>
            <DialogDescription>
              All public blog posts—especially AI-assisted drafts—require explicit human technical
              accuracy verification before publication.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 text-sm">
            <div className="flex items-start gap-2 rounded-lg border bg-muted/20 p-3 text-xs">
              <Checkbox
                id="human-confirm-publish"
                checked={humanConfirmed}
                onCheckedChange={(next) => setHumanConfirmed(Boolean(next))}
              />
              <Label
                htmlFor="human-confirm-publish"
                className="text-xs font-normal leading-relaxed"
              >
                I confirm I have reviewed this article and verified that all DockMore features,
                provider limits, pricing, and technical instructions are accurate.
              </Label>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="schedule-at" className="text-xs">
                Optional Future Schedule (ISO / Local)
              </Label>
              <Input
                id="schedule-at"
                type="datetime-local"
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter className="flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={publishActionMutation.isPending}
              onClick={() => publishActionMutation.mutate({ action: "submit_review" })}
            >
              Mark In Review
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={publishActionMutation.isPending}
              onClick={() => publishActionMutation.mutate({ action: "unpublish" })}
            >
              Revert to Draft
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={!humanConfirmed || !scheduledAt || publishActionMutation.isPending}
              onClick={() => publishActionMutation.mutate({ action: "schedule" })}
            >
              <CalendarClock className="size-3.5" />
              Schedule
            </Button>
            <Button
              size="sm"
              disabled={!humanConfirmed || publishActionMutation.isPending}
              onClick={() => publishActionMutation.mutate({ action: "publish" })}
            >
              <CheckCircle2 className="size-3.5" />
              Publish Now
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
