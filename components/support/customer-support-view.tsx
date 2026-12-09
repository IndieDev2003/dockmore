"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LifeBuoy, MessageSquarePlus, RefreshCw, RotateCcw, Send } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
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

interface TicketSummary {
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

export function CustomerSupportView() {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [category, setCategory] = useState("storage_connections");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [replyBody, setReplyBody] = useState("");

  const ticketsQuery = useQuery({
    queryKey: ["support-tickets"],
    queryFn: () => apiFetch<{ tickets: TicketSummary[] }>("/api/v1/support/tickets"),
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
    mutationFn: () =>
      apiFetch<{ ticket: TicketSummary }>("/api/v1/support/tickets", {
        method: "POST",
        body: JSON.stringify({ category, subject, description }),
      }),
    onSuccess: (res) => {
      toast.success(`Support ticket ${res.ticket.ticketNumber} created`);
      setCreateOpen(false);
      setSubject("");
      setDescription("");
      setSelectedId(res.ticket.id);
      void queryClient.invalidateQueries({ queryKey: ["support-tickets"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to create ticket"),
  });

  const replyMutation = useMutation({
    mutationFn: () =>
      apiFetch("/api/v1/support/messages", {
        method: "POST",
        body: JSON.stringify({ ticketId: selectedId, body: replyBody }),
      }),
    onSuccess: () => {
      toast.success("Reply sent");
      setReplyBody("");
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
          <DialogContent>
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
                createMutation.mutate();
              }}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <Label htmlFor="ticket-category">Category</Label>
                <Select value={category} onValueChange={(v) => setCategory(v ?? "other")}>
                  <SelectTrigger id="ticket-category">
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
              <div className="space-y-1.5">
                <Label htmlFor="ticket-subject">Subject</Label>
                <Input
                  id="ticket-subject"
                  required
                  minLength={3}
                  maxLength={200}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Brief summary of the issue"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ticket-description">Description</Label>
                <Textarea
                  id="ticket-description"
                  required
                  minLength={10}
                  maxLength={10000}
                  rows={5}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Include provider type, error code, and steps to reproduce..."
                />
              </div>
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
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedId(t.id)}
                  className={`w-full rounded-lg border p-3 text-left transition-colors ${
                    selectedId === t.id ? "border-primary bg-accent/40" : "hover:bg-muted/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {t.ticketNumber}
                    </span>
                    <Badge variant="outline" className="capitalize text-[10px]">
                      {t.status.replace(/_/g, " ")}
                    </Badge>
                  </div>
                  <p className="mt-1 truncate text-sm font-medium">{t.subject}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Updated {formatRelativeDate(t.lastMessageAt)}
                  </p>
                </button>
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
                      if (replyBody.trim()) replyMutation.mutate();
                    }}
                    className="space-y-2 border-t pt-4"
                  >
                    <Label htmlFor="customer-reply">Reply</Label>
                    <Textarea
                      id="customer-reply"
                      rows={3}
                      value={replyBody}
                      onChange={(e) => setReplyBody(e.target.value)}
                      placeholder="Write your reply..."
                      required
                    />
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
