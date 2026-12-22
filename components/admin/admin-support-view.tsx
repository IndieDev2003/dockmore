"use client";

import { useForm } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, LifeBuoy, Plus, Save, Send, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { TiptapEditor } from "@/components/blog/tiptap-editor";
import { FormFieldError } from "@/components/forms/field-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api/client";
import { formatDateTime } from "@/lib/utils/format";

interface AdminTicketRow {
  id: string;
  ticketNumber: string;
  workspaceName: string;
  category: string;
  subject: string;
  status: string;
  priority: string;
  lastMessageAt: string;
}

interface AdminTicketDetail {
  ticket: AdminTicketRow;
  workspaceMeta: {
    name: string;
    status: string;
    planCode: string;
    subscriptionStatus: string;
    connections: { name: string; provider: string; status: string }[];
  };
  messages: {
    id: string;
    senderType: string;
    senderName: string;
    body: string;
    isInternalNote: boolean;
    createdAt: string;
  }[];
}

interface HelpArticleAdminItem {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  category: string;
  contentJson: Record<string, unknown>;
  contentHtml: string;
  status: "draft" | "published" | "archived";
  updatedAt: string;
}

export function AdminSupportView() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);

  // Knowledge base state
  const [kbEditingId, setKbEditingId] = useState<string | null>(null);
  const [kbCreating, setKbCreating] = useState(false);
  const [kbTitle, setKbTitle] = useState("");
  const [kbSlug, setKbSlug] = useState("");
  const [kbCategory, setKbCategory] = useState("General");
  const [kbExcerpt, setKbExcerpt] = useState("");
  const [kbStatus, setKbStatus] = useState<"draft" | "published" | "archived">("draft");
  const [kbHtml, setKbHtml] = useState("<p></p>");
  const [kbJson, setKbJson] = useState<Record<string, unknown>>({ type: "doc", content: [] });

  const ticketsQuery = useQuery({
    queryKey: ["admin-support-tickets", statusFilter],
    queryFn: () =>
      apiFetch<{ tickets: AdminTicketRow[] }>(
        `/api/v1/admin/support${statusFilter !== "all" ? `?status=${statusFilter}` : ""}`,
      ),
  });

  const ticketDetailQuery = useQuery({
    queryKey: ["admin-support-ticket", selectedTicketId],
    enabled: Boolean(selectedTicketId),
    queryFn: () => apiFetch<AdminTicketDetail>(`/api/v1/admin/support/${selectedTicketId}`),
  });

  const kbQuery = useQuery({
    queryKey: ["admin-help-articles"],
    queryFn: () => apiFetch<{ articles: HelpArticleAdminItem[] }>("/api/v1/admin/help-articles"),
  });

  const updateTicketMutation = useMutation({
    mutationFn: (payload: { status?: string; priority?: string }) =>
      apiFetch(`/api/v1/admin/support/${selectedTicketId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      toast.success("Ticket updated");
      void queryClient.invalidateQueries({ queryKey: ["admin-support-tickets"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-support-ticket", selectedTicketId] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Update failed"),
  });

  const sendMessageMutation = useMutation({
    mutationFn: (payload: { body: string; isInternalNote: boolean }) =>
      apiFetch(`/api/v1/admin/support/${selectedTicketId}/messages`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (_res, variables) => {
      toast.success(variables.isInternalNote ? "Internal note added" : "Reply sent to customer");
      staffReplyForm.reset();
      void queryClient.invalidateQueries({ queryKey: ["admin-support-ticket", selectedTicketId] });
      void queryClient.invalidateQueries({ queryKey: ["admin-support-tickets"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Send failed"),
  });

  const staffReplyForm = useForm({
    defaultValues: {
      body: "",
      isInternalNote: false,
    },
    onSubmit: async ({ value }) => {
      if (!value.body.trim()) return;
      await sendMessageMutation.mutateAsync({
        body: value.body.trim(),
        isInternalNote: value.isInternalNote,
      });
    },
  });

  const saveKbMutation = useMutation({
    mutationFn: () => {
      const payload = {
        title: kbTitle,
        slug: kbSlug.trim() || undefined,
        category: kbCategory,
        excerpt: kbExcerpt,
        status: kbStatus,
        contentJson: kbJson,
        contentHtml: kbHtml,
      };
      if (kbEditingId) {
        return apiFetch(`/api/v1/admin/help-articles/${kbEditingId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      }
      return apiFetch("/api/v1/admin/help-articles", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      toast.success("Help article saved");
      setKbCreating(false);
      setKbEditingId(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-help-articles"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Save failed"),
  });

  const deleteKbMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/admin/help-articles/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Help article deleted");
      setKbEditingId(null);
      setKbCreating(false);
      void queryClient.invalidateQueries({ queryKey: ["admin-help-articles"] });
    },
  });

  const tickets = ticketsQuery.data?.tickets ?? [];
  const detail = ticketDetailQuery.data;
  const articles = kbQuery.data?.articles ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <LifeBuoy className="size-5 text-primary" />
          Support &amp; Knowledge Base
        </h1>
        <p className="text-sm text-muted-foreground">
          Manage customer tickets and publish Help Center articles. Customer credentials and private
          files are never accessible to support staff.
        </p>
      </div>

      <Tabs defaultValue="tickets" className="space-y-4">
        <TabsList>
          <TabsTrigger value="tickets">Ticket Queue ({tickets.length})</TabsTrigger>
          <TabsTrigger value="kb">Knowledge Base CMS ({articles.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="tickets" className="space-y-4">
          <div className="flex items-center gap-3">
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v ?? "all")}>
              <SelectTrigger className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Ticket Statuses</SelectItem>
                <SelectItem value="open">Open</SelectItem>
                <SelectItem value="in_progress">In Progress</SelectItem>
                <SelectItem value="waiting_for_support">Waiting for Support</SelectItem>
                <SelectItem value="waiting_for_customer">Waiting for Customer</SelectItem>
                <SelectItem value="resolved">Resolved</SelectItem>
                <SelectItem value="closed">Closed</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-4">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Queue</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {ticketsQuery.isLoading ? (
                  <Skeleton className="h-48 w-full" />
                ) : tickets.length === 0 ? (
                  <p className="py-6 text-xs text-muted-foreground">No tickets found.</p>
                ) : (
                  tickets.map((t) => (
                    <Button
                      key={t.id}
                      type="button"
                      variant="ghost"
                      onClick={() => setSelectedTicketId(t.id)}
                      className={`h-auto w-full flex-col items-stretch justify-start gap-1 whitespace-normal rounded-lg border p-2.5 text-left text-xs font-normal ${
                        selectedTicketId === t.id
                          ? "border-primary bg-accent/40"
                          : "hover:bg-muted/40"
                      }`}
                    >
                      <div className="flex w-full items-center justify-between">
                        <span className="font-mono text-[11px]">{t.ticketNumber}</span>
                        <Badge variant="outline" className="text-[10px]">
                          {t.priority}
                        </Badge>
                      </div>
                      <p className="truncate font-medium">{t.subject}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {t.workspaceName} · {t.status.replace(/_/g, " ")}
                      </p>
                    </Button>
                  ))
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-8">
              {!selectedTicketId ? (
                <CardContent className="flex h-72 items-center justify-center text-sm text-muted-foreground">
                  Select a ticket to inspect metadata and reply.
                </CardContent>
              ) : ticketDetailQuery.isLoading || !detail ? (
                <CardContent className="p-6">
                  <Skeleton className="h-64 w-full" />
                </CardContent>
              ) : (
                <>
                  <CardHeader className="border-b space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs text-muted-foreground">
                          {detail.ticket.ticketNumber} · {detail.ticket.category.replace(/_/g, " ")}
                        </p>
                        <CardTitle className="text-lg">{detail.ticket.subject}</CardTitle>
                      </div>
                      <div className="flex items-center gap-2">
                        <Select
                          value={detail.ticket.status}
                          onValueChange={(v) => {
                            if (v) updateTicketMutation.mutate({ status: v });
                          }}
                        >
                          <SelectTrigger className="h-8 w-40 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="open">Open</SelectItem>
                            <SelectItem value="in_progress">In Progress</SelectItem>
                            <SelectItem value="waiting_for_customer">Waiting Customer</SelectItem>
                            <SelectItem value="waiting_for_support">Waiting Support</SelectItem>
                            <SelectItem value="resolved">Resolved</SelectItem>
                            <SelectItem value="closed">Closed</SelectItem>
                          </SelectContent>
                        </Select>

                        <Select
                          value={detail.ticket.priority}
                          onValueChange={(v) => {
                            if (v) updateTicketMutation.mutate({ priority: v });
                          }}
                        >
                          <SelectTrigger className="h-8 w-28 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="low">Low</SelectItem>
                            <SelectItem value="normal">Normal</SelectItem>
                            <SelectItem value="high">High</SelectItem>
                            <SelectItem value="urgent">Urgent</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                      <Badge variant="outline">
                        Workspace: {detail.workspaceMeta.name} ({detail.workspaceMeta.planCode})
                      </Badge>
                      {detail.workspaceMeta.connections.map((c) => (
                        <Badge key={`${c.name}-${c.provider}`} variant="secondary">
                          {c.provider}: {c.status}
                        </Badge>
                      ))}
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-4 pt-4">
                    <div className="max-h-80 space-y-2.5 overflow-y-auto">
                      {detail.messages.map((m) => (
                        <div
                          key={m.id}
                          className={`rounded-lg border p-3 text-xs ${
                            m.isInternalNote
                              ? "border-amber-500/40 bg-amber-500/10"
                              : m.senderType === "support"
                                ? "bg-primary/5"
                                : "bg-muted/20"
                          }`}
                        >
                          <div className="mb-1 flex items-center justify-between text-muted-foreground">
                            <span className="font-medium text-foreground">
                              {m.senderName} {m.isInternalNote ? "(Internal Note)" : ""}
                            </span>
                            <span>{formatDateTime(m.createdAt)}</span>
                          </div>
                          <p className="whitespace-pre-wrap text-sm">{m.body}</p>
                        </div>
                      ))}
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        void staffReplyForm.handleSubmit();
                      }}
                      className="space-y-2 border-t pt-4"
                    >
                      <staffReplyForm.Field
                        name="body"
                        validators={{
                          onChange: ({ value }) =>
                            !value.trim() ? "Reply message cannot be empty" : undefined,
                        }}
                      >
                        {(field) => (
                          <div className="space-y-1">
                            <staffReplyForm.Subscribe selector={(s) => s.values.isInternalNote}>
                              {(internalFlag) => (
                                <Textarea
                                  rows={3}
                                  value={field.state.value}
                                  onBlur={field.handleBlur}
                                  onChange={(e) => field.handleChange(e.target.value)}
                                  placeholder={
                                    internalFlag
                                      ? "Write an internal staff-only note..."
                                      : "Reply to customer..."
                                  }
                                  required
                                />
                              )}
                            </staffReplyForm.Subscribe>
                            <FormFieldError meta={field.state.meta} />
                          </div>
                        )}
                      </staffReplyForm.Field>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <staffReplyForm.Field name="isInternalNote">
                          {(field) => (
                            <div className="flex items-center gap-2 text-xs">
                              <Checkbox
                                id="support-internal-note"
                                checked={field.state.value}
                                onCheckedChange={(v) => field.handleChange(Boolean(v))}
                              />
                              <Label
                                htmlFor="support-internal-note"
                                className="text-xs font-normal"
                              >
                                Internal note (hidden from customer)
                              </Label>
                            </div>
                          )}
                        </staffReplyForm.Field>
                        <staffReplyForm.Subscribe selector={(s) => s.values.isInternalNote}>
                          {(internalFlag) => (
                            <Button
                              type="submit"
                              size="sm"
                              disabled={sendMessageMutation.isPending}
                            >
                              <Send className="size-3.5" />
                              {internalFlag ? "Save Note" : "Send Reply"}
                            </Button>
                          )}
                        </staffReplyForm.Subscribe>
                      </div>
                    </form>
                  </CardContent>
                </>
              )}
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="kb" className="space-y-4">
          <div className="flex justify-end">
            <Button
              size="sm"
              onClick={() => {
                setKbEditingId(null);
                setKbCreating(true);
                setKbTitle("");
                setKbSlug("");
                setKbCategory("General");
                setKbExcerpt("");
                setKbStatus("draft");
                setKbHtml("<p></p>");
                setKbJson({ type: "doc", content: [] });
              }}
            >
              <Plus className="size-4" />
              New Help Article
            </Button>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-4">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <BookOpen className="size-4" />
                  Help Articles
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {articles.map((a) => (
                  <Button
                    key={a.id}
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setKbCreating(false);
                      setKbEditingId(a.id);
                      setKbTitle(a.title);
                      setKbSlug(a.slug);
                      setKbCategory(a.category);
                      setKbExcerpt(a.excerpt);
                      setKbStatus(a.status);
                      setKbHtml(a.contentHtml || "<p></p>");
                      setKbJson(a.contentJson ?? { type: "doc", content: [] });
                    }}
                    className={`h-auto w-full flex-col items-stretch justify-start gap-1 whitespace-normal rounded-lg border p-2.5 text-left text-xs font-normal ${
                      kbEditingId === a.id ? "border-primary bg-accent/40" : "hover:bg-muted/40"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <Badge variant="outline" className="text-[10px]">
                        {a.status}
                      </Badge>
                      <span className="text-[11px] text-muted-foreground">{a.category}</span>
                    </div>
                    <p className="truncate font-medium">{a.title}</p>
                  </Button>
                ))}
              </CardContent>
            </Card>

            <Card className="lg:col-span-8">
              {!kbCreating && !kbEditingId ? (
                <CardContent className="flex h-64 items-center justify-center text-sm text-muted-foreground">
                  Select a Help Center article or create a new one.
                </CardContent>
              ) : (
                <CardContent className="space-y-4 pt-6">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1 sm:col-span-2">
                      <Label>Title</Label>
                      <Input value={kbTitle} onChange={(e) => setKbTitle(e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <Label>Status</Label>
                      <Select
                        value={kbStatus}
                        onValueChange={(v) => setKbStatus((v as typeof kbStatus) ?? "draft")}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="draft">Draft</SelectItem>
                          <SelectItem value="published">Published</SelectItem>
                          <SelectItem value="archived">Archived</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label>Slug</Label>
                      <Input value={kbSlug} onChange={(e) => setKbSlug(e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <Label>Category</Label>
                      <Input value={kbCategory} onChange={(e) => setKbCategory(e.target.value)} />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label>Excerpt</Label>
                    <Textarea
                      rows={2}
                      value={kbExcerpt}
                      onChange={(e) => setKbExcerpt(e.target.value)}
                    />
                  </div>
                  <TiptapEditor
                    initialHtml={kbHtml}
                    onChange={({ json, html }) => {
                      setKbJson(json);
                      setKbHtml(html);
                    }}
                  />
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      disabled={saveKbMutation.isPending || kbTitle.trim().length < 2}
                      onClick={() => saveKbMutation.mutate()}
                    >
                      <Save className="size-3.5" />
                      Save Help Article
                    </Button>
                    {kbEditingId && (
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => deleteKbMutation.mutate(kbEditingId)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    )}
                  </div>
                </CardContent>
              )}
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
