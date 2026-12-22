"use client";

import { useForm } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LifeBuoy, MessageSquarePlus, RefreshCw, RotateCcw, Send } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { FormFieldError } from "@/components/forms/field-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import { formatDateTime, formatRelativeDate } from "@/lib/utils/format";

export interface TicketSummary {
  id: string;
  ticketNumber: string;
  category: string;
  subject: string;
  status: string;
  priority: string;
  lastMessageAt: string;
  resolvedAt: string | null;
  createdAt: string;
}

interface TicketMessage {
  id: string;
  senderType: "customer" | "support" | "system";
  senderName: string;
  body: string;
  createdAt: string;
}

const CATEGORIES = [
  { value: "account_login", label: "Account and login" },
  { value: "billing_payments", label: "Billing and payments" },
  { value: "storage_connections", label: "Storage connections" },
  { value: "upload_download", label: "Upload and download" },
  { value: "file_transfers", label: "File transfers" },
  { value: "synchronization", label: "Synchronization" },
  { value: "bug_report", label: "Bug report" },
  { value: "feature_request", label: "Feature request" },
  { value: "other", label: "Other" },
];

export function CustomerSupportView({ initialTickets }: { initialTickets?: TicketSummary[] }) {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const ticketsQuery = useQuery({
    queryKey: ["support-tickets"],
    queryFn: () => apiFetch<{ tickets: TicketSummary[] }>("/api/v1/support/tickets"),
    initialData: initialTickets ? { tickets: initialTickets } : undefined,
  });

  const detailQuery = useQuery({
    queryKey: ["support-ticket", selectedId],
    enabled: Boolean(selectedId),
    queryFn: () =>
      apiFetch<{ ticket: TicketSummary; messages: TicketMessage[] }>(
        `/api/v1/support/tickets/${selectedId}`,
      ),
  });

  const createMutation = useMutation({
    mutationFn: (payload: { category: string; subject: string; description: string }) =>
      apiFetch<{ ticket: TicketSummary }>("/api/v1/support/tickets", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      toast.success(`Support ticket ${res.ticket.ticketNumber} created`);
      setCreateOpen(false);
      createTicketForm.reset();
      setSelectedId(res.ticket.id);
      void queryClient.invalidateQueries({ queryKey: ["support-tickets"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to create ticket"),
  });

  const replyMutation = useMutation({
    mutationFn: (body: string) =>
      apiFetch("/api/v1/support/messages", {
        method: "POST",
        body: JSON.stringify({ ticketId: selectedId, body }),
      }),
    onSuccess: () => {
      toast.success("Reply sent");
      replyForm.reset();
      void queryClient.invalidateQueries({ queryKey: ["support-ticket", selectedId] });
      void queryClient.invalidateQueries({ queryKey: ["support-tickets"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to send reply"),
  });

  const reopenMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/v1/support/tickets/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "reopen" }),
      }),
    onSuccess: () => {
      toast.success("Ticket reopened");
      void queryClient.invalidateQueries({ queryKey: ["support-ticket", selectedId] });
      void queryClient.invalidateQueries({ queryKey: ["support-tickets"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to reopen ticket"),
  });

  const createTicketForm = useForm({
    defaultValues: {
      category: "storage_connections",
      subject: "",
      description: "",
    },
    onSubmit: async ({ value }) => {
      await createMutation.mutateAsync({
        category: value.category,
        subject: value.subject.trim(),
        description: value.description.trim(),
      });
    },
  });

  const replyForm = useForm({
    defaultValues: {
      body: "",
    },
    onSubmit: async ({ value }) => {
      if (!value.body.trim()) return;
      await replyMutation.mutateAsync(value.body.trim());
    },
  });

  const tickets = ticketsQuery.data?.tickets ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <LifeBuoy className="size-5 text-primary" />
            Workspace Support
          </h1>
          <p className="text-sm text-muted-foreground">
            Create and track support requests for your workspace. Never paste storage access keys or
            passwords into support messages.
          </p>
        </div>

        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogTrigger
            render={
              <Button size="sm">
                <MessageSquarePlus className="size-4" />
                New Support Ticket
              </Button>
            }
          />
          <DialogContent className="max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Create Support Ticket</DialogTitle>
              <DialogDescription>
                Describe your issue cleanly. Support staff never see your decrypted storage keys or
                private files.
              </DialogDescription>
            </DialogHeader>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                e.stopPropagation();
                void createTicketForm.handleSubmit();
              }}
              className="space-y-4"
            >
              <createTicketForm.Field name="category">
                {(field) => (
                  <div className="space-y-1.5">
                    <Label htmlFor="ticket-category">Category</Label>
                    <Select
                      value={field.state.value}
                      onValueChange={(v) => field.handleChange(v ?? "other")}
                    >
                      <SelectTrigger id="ticket-category" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CATEGORIES.map((c) => (
                          <SelectItem key={c.value} value={c.value}>
                            {c.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </createTicketForm.Field>

              <createTicketForm.Field
                name="subject"
                validators={{
                  onChange: ({ value }) => {
                    const trimmed = value.trim();
                    if (trimmed.length < 3) return "Subject must be at least 3 characters";
                    if (trimmed.length > 200) return "Subject must be 200 characters or fewer";
                    return undefined;
                  },
                }}
              >
                {(field) => (
                  <div className="space-y-1.5">
                    <Label htmlFor="ticket-subject">Subject</Label>
                    <Input
                      id="ticket-subject"
                      required
                      minLength={3}
                      maxLength={200}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      placeholder="Brief summary of the issue"
                    />
                    <FormFieldError meta={field.state.meta} />
                  </div>
                )}
              </createTicketForm.Field>

              <createTicketForm.Field
                name="description"
                validators={{
                  onChange: ({ value }) => {
                    const trimmed = value.trim();
                    if (trimmed.length < 10) return "Description must be at least 10 characters";
                    if (trimmed.length > 10000)
                      return "Description must be 10,000 characters or fewer";
                    return undefined;
                  },
                }}
              >
                {(field) => (
                  <div className="space-y-1.5">
                    <Label htmlFor="ticket-description">Description</Label>
                    <Textarea
                      id="ticket-description"
                      required
                      minLength={10}
                      maxLength={10000}
                      rows={5}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      placeholder="Include provider type, error code, and steps to reproduce..."
                    />
                    <FormFieldError meta={field.state.meta} />
                  </div>
                )}
              </createTicketForm.Field>

              <DialogFooter>
                <Button type="submit" disabled={createMutation.isPending}>
                  {createMutation.isPending ? "Submitting..." : "Submit Ticket"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle className="text-base">Your Tickets ({tickets.length})</CardTitle>
              <CardDescription>Select a ticket to view conversation history.</CardDescription>
            </div>
            <Button variant="ghost" size="icon-sm" onClick={() => ticketsQuery.refetch()}>
              <RefreshCw className="size-4" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {ticketsQuery.isLoading ? (
              <Skeleton className="h-40 w-full" />
            ) : tickets.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No support tickets yet. Click &ldquo;New Support Ticket&rdquo; if you need help.
              </p>
            ) : (
              tickets.map((t) => (
                <Button
                  key={t.id}
                  type="button"
                  variant="ghost"
                  onClick={() => setSelectedId(t.id)}
                  className={`h-auto w-full flex-col items-stretch justify-start gap-1 whitespace-normal rounded-lg border p-3 text-left font-normal ${
                    selectedId === t.id ? "border-primary bg-accent/40" : "hover:bg-muted/40"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {t.ticketNumber}
                    </span>
                    <Badge variant="outline" className="text-[10px] capitalize">
                      {t.status.replace(/_/g, " ")}
                    </Badge>
                  </div>
                  <p className="truncate text-sm font-medium">{t.subject}</p>
                  <p className="text-xs text-muted-foreground" suppressHydrationWarning>
                    Updated {formatRelativeDate(t.lastMessageAt)}
                  </p>
                </Button>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-3">
          {!selectedId ? (
            <CardContent className="flex h-72 items-center justify-center text-sm text-muted-foreground">
              Select a support ticket from the left to view messages and reply.
            </CardContent>
          ) : detailQuery.isLoading || !detailQuery.data ? (
            <CardContent className="p-6">
              <Skeleton className="h-64 w-full" />
            </CardContent>
          ) : (
            <>
              <CardHeader className="border-b">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-mono text-xs text-muted-foreground">
                      {detailQuery.data.ticket.ticketNumber} ·{" "}
                      {detailQuery.data.ticket.category.replace(/_/g, " ")}
                    </p>
                    <CardTitle className="text-lg">{detailQuery.data.ticket.subject}</CardTitle>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary" className="capitalize">
                      {detailQuery.data.ticket.status.replace(/_/g, " ")}
                    </Badge>
                    {(detailQuery.data.ticket.status === "resolved" ||
                      detailQuery.data.ticket.status === "closed") && (
                      <Button
                        size="xs"
                        variant="outline"
                        disabled={reopenMutation.isPending}
                        onClick={() => reopenMutation.mutate(detailQuery.data.ticket.id)}
                      >
                        <RotateCcw className="size-3.5" />
                        Reopen
                      </Button>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4 pt-4">
                <div className="max-h-96 space-y-3 overflow-y-auto pr-1">
                  {detailQuery.data.messages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-lg border p-3 text-sm ${
                        m.senderType === "support"
                          ? "bg-primary/5 border-primary/20"
                          : "bg-muted/20"
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">{m.senderName}</span>
                        <span>{formatDateTime(m.createdAt)}</span>
                      </div>
                      <p className="whitespace-pre-wrap text-foreground">{m.body}</p>
                    </div>
                  ))}
                </div>

                {detailQuery.data.ticket.status !== "closed" && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      void replyForm.handleSubmit();
                    }}
                    className="space-y-2 border-t pt-4"
                  >
                    <replyForm.Field
                      name="body"
                      validators={{
                        onChange: ({ value }) =>
                          !value.trim() ? "Reply message is required" : undefined,
                      }}
                    >
                      {(field) => (
                        <div className="space-y-1.5">
                          <Label htmlFor="customer-reply">Reply</Label>
                          <Textarea
                            id="customer-reply"
                            rows={3}
                            value={field.state.value}
                            onBlur={field.handleBlur}
                            onChange={(e) => field.handleChange(e.target.value)}
                            placeholder="Write your reply..."
                            required
                          />
                          <FormFieldError meta={field.state.meta} />
                        </div>
                      )}
                    </replyForm.Field>
                    <Button type="submit" size="sm" disabled={replyMutation.isPending}>
                      <Send className="size-3.5" />
                      {replyMutation.isPending ? "Sending..." : "Send Reply"}
                    </Button>
                  </form>
                )}
              </CardContent>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
