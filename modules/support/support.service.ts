import crypto from "node:crypto";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db/mongoose";
import { sanitizeEmailTagValue, sendEmail } from "@/lib/email/resend";
import {
  buildContactAdminAlertTemplate,
  buildContactConfirmationTemplate,
} from "@/lib/email/templates";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { ContactSubmissionModel } from "@/models/contact-submission.model";
import { StorageConnectionModel } from "@/models/storage-connection.model";
import { SubscriptionModel } from "@/models/subscription.model";
import { type SupportAttachmentMeta, SupportMessageModel } from "@/models/support-message.model";
import {
  type SupportTicketCategory,
  SupportTicketModel,
  type SupportTicketPriority,
  type SupportTicketStatus,
} from "@/models/support-ticket.model";
import { WorkspaceModel } from "@/models/workspace.model";
import { recordActivity } from "@/modules/activity/activity.service";
import { createNotification } from "@/modules/notifications/notification.service";

function generateTicketNumber(): string {
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  const date = new Date().toISOString().slice(2, 10).replace(/-/g, "");
  return `DM-${date}-${suffix}`;
}

export async function createSupportTicket(params: {
  userId: string;
  userName: string;
  userEmail: string;
  workspaceId: mongoose.Types.ObjectId;
  category: SupportTicketCategory;
  subject: string;
  description: string;
  attachments?: SupportAttachmentMeta[];
}) {
  await connectDB();

  const ticket = await SupportTicketModel.create({
    ticketNumber: generateTicketNumber(),
    ownerId: params.userId,
    workspaceId: params.workspaceId,
    category: params.category,
    subject: params.subject.trim(),
    status: "open",
    priority: "normal",
    assignedAdminId: null,
    lastMessageAt: new Date(),
    resolvedAt: null,
  });

  const message = await SupportMessageModel.create({
    ticketId: ticket._id,
    workspaceId: params.workspaceId,
    senderId: params.userId,
    senderType: "customer",
    senderName: params.userName.trim() || params.userEmail,
    body: params.description.trim(),
    isInternalNote: false,
    attachments: params.attachments ?? [],
  });

  await recordActivity({
    userId: params.userId,
    workspaceId: params.workspaceId,
    action: "support.ticket.created",
    resourceType: "support",
    resourceId: ticket._id.toString(),
    resourceName: ticket.ticketNumber,
    status: "success",
  });

  return {
    id: ticket._id.toString(),
    ticketNumber: ticket.ticketNumber,
    category: ticket.category,
    subject: ticket.subject,
    status: ticket.status,
    priority: ticket.priority,
    lastMessageAt: ticket.lastMessageAt.toISOString(),
    createdAt: ticket.createdAt.toISOString(),
    initialMessageId: message._id.toString(),
  };
}

export async function listWorkspaceTickets(workspaceId: mongoose.Types.ObjectId) {
  await connectDB();
  const tickets = await SupportTicketModel.find({ workspaceId })
    .sort({ lastMessageAt: -1 })
    .limit(100)
    .lean();

  return tickets.map((t) => ({
    id: t._id.toString(),
    ticketNumber: t.ticketNumber,
    category: t.category,
    subject: t.subject,
    status: t.status,
    priority: t.priority,
    lastMessageAt: t.lastMessageAt.toISOString(),
    resolvedAt: t.resolvedAt ? t.resolvedAt.toISOString() : null,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  }));
}

export async function getWorkspaceTicketDetail(
  workspaceId: mongoose.Types.ObjectId,
  ticketId: string,
) {
  await connectDB();
  if (!mongoose.isValidObjectId(ticketId)) {
    throw new ValidationError("Invalid support ticket ID");
  }

  const ticket = await SupportTicketModel.findOne({
    _id: new mongoose.Types.ObjectId(ticketId),
    workspaceId,
  }).lean();

  if (!ticket) {
    throw new NotFoundError("Support ticket not found");
  }

  // Customers NEVER see internal staff notes
  const messages = await SupportMessageModel.find({
    ticketId: ticket._id,
    workspaceId,
    isInternalNote: false,
  })
    .sort({ createdAt: 1 })
    .lean();

  return {
    ticket: {
      id: ticket._id.toString(),
      ticketNumber: ticket.ticketNumber,
      category: ticket.category,
      subject: ticket.subject,
      status: ticket.status,
      priority: ticket.priority,
      lastMessageAt: ticket.lastMessageAt.toISOString(),
      resolvedAt: ticket.resolvedAt ? ticket.resolvedAt.toISOString() : null,
      createdAt: ticket.createdAt.toISOString(),
    },
    messages: messages.map((m) => ({
      id: m._id.toString(),
      senderType: m.senderType,
      senderName: m.senderName,
      body: m.body,
      attachments: m.attachments,
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

export async function addCustomerTicketMessage(params: {
  userId: string;
  userName: string;
  workspaceId: mongoose.Types.ObjectId;
  ticketId: string;
  body: string;
  attachments?: SupportAttachmentMeta[];
}) {
  await connectDB();
  if (!mongoose.isValidObjectId(params.ticketId)) {
    throw new ValidationError("Invalid support ticket ID");
  }

  const ticket = await SupportTicketModel.findOne({
    _id: new mongoose.Types.ObjectId(params.ticketId),
    workspaceId: params.workspaceId,
  });

  if (!ticket) {
    throw new NotFoundError("Support ticket not found");
  }
  if (ticket.status === "closed") {
    throw new ValidationError("Closed tickets must be reopened before replying");
  }

  const now = new Date();
  const message = await SupportMessageModel.create({
    ticketId: ticket._id,
    workspaceId: params.workspaceId,
    senderId: params.userId,
    senderType: "customer",
    senderName: params.userName,
    body: params.body.trim(),
    isInternalNote: false,
    attachments: params.attachments ?? [],
  });

  if (ticket.status === "waiting_for_customer" || ticket.status === "resolved") {
    ticket.status = "waiting_for_support";
  }
  ticket.lastMessageAt = now;
  await ticket.save();

  return {
    id: message._id.toString(),
    senderType: message.senderType,
    senderName: message.senderName,
    body: message.body,
    attachments: message.attachments,
    createdAt: message.createdAt.toISOString(),
  };
}

export async function reopenWorkspaceTicket(params: {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  ticketId: string;
}) {
  await connectDB();
  if (!mongoose.isValidObjectId(params.ticketId)) {
    throw new ValidationError("Invalid support ticket ID");
  }
  const ticket = await SupportTicketModel.findOne({
    _id: new mongoose.Types.ObjectId(params.ticketId),
    workspaceId: params.workspaceId,
  });
  if (!ticket) {
    throw new NotFoundError("Support ticket not found");
  }
  if (ticket.status !== "resolved" && ticket.status !== "closed") {
    throw new ValidationError("Only resolved or closed tickets can be reopened");
  }

  ticket.status = "open";
  ticket.resolvedAt = null;
  ticket.lastMessageAt = new Date();
  await ticket.save();

  await recordActivity({
    userId: params.userId,
    workspaceId: params.workspaceId,
    action: "support.ticket.reopened",
    resourceType: "support",
    resourceId: ticket._id.toString(),
    resourceName: ticket.ticketNumber,
    status: "success",
  });

  return { id: ticket._id.toString(), status: ticket.status };
}

// Admin support queue
export async function listAdminTickets(filters?: {
  status?: SupportTicketStatus;
  category?: SupportTicketCategory;
  search?: string;
}) {
  await connectDB();
  const query: Record<string, unknown> = {};
  if (filters?.status) query.status = filters.status;
  if (filters?.category) query.category = filters.category;
  if (filters?.search?.trim()) {
    const regex = new RegExp(filters.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    query.$or = [{ ticketNumber: regex }, { subject: regex }];
  }

  const tickets = await SupportTicketModel.find(query)
    .sort({ lastMessageAt: -1 })
    .limit(100)
    .lean();

  const wsIds = tickets.map((t) => t.workspaceId);
  const workspaces = await WorkspaceModel.find({ _id: { $in: wsIds } })
    .select("name slug")
    .lean();
  const wsMap = new Map(workspaces.map((w) => [w._id.toString(), w]));

  return tickets.map((t) => {
    const ws = wsMap.get(t.workspaceId.toString());
    return {
      id: t._id.toString(),
      ticketNumber: t.ticketNumber,
      ownerId: t.ownerId,
      workspaceId: t.workspaceId.toString(),
      workspaceName: ws?.name ?? "Workspace",
      category: t.category,
      subject: t.subject,
      status: t.status,
      priority: t.priority,
      assignedAdminId: t.assignedAdminId,
      lastMessageAt: t.lastMessageAt.toISOString(),
      createdAt: t.createdAt.toISOString(),
    };
  });
}

export async function getAdminTicketDetail(ticketId: string) {
  await connectDB();
  if (!mongoose.isValidObjectId(ticketId)) {
    throw new ValidationError("Invalid support ticket ID");
  }

  const ticket = await SupportTicketModel.findById(ticketId).lean();
  if (!ticket) {
    throw new NotFoundError("Support ticket not found");
  }

  // Only safe metadata (plan + provider names/statuses) — NEVER credentials or files
  const [messages, workspace, subscription, connections] = await Promise.all([
    SupportMessageModel.find({ ticketId: ticket._id }).sort({ createdAt: 1 }).lean(),
    WorkspaceModel.findById(ticket.workspaceId).select("name slug status").lean(),
    SubscriptionModel.findOne({ workspaceId: ticket.workspaceId })
      .select("planCode status billingProvider")
      .lean(),
    StorageConnectionModel.find({
      workspaceId: ticket.workspaceId,
      status: { $ne: "disconnected" },
    })
      .select("provider status name")
      .lean(),
  ]);

  return {
    ticket: {
      id: ticket._id.toString(),
      ticketNumber: ticket.ticketNumber,
      ownerId: ticket.ownerId,
      workspaceId: ticket.workspaceId.toString(),
      category: ticket.category,
      subject: ticket.subject,
      status: ticket.status,
      priority: ticket.priority,
      assignedAdminId: ticket.assignedAdminId,
      lastMessageAt: ticket.lastMessageAt.toISOString(),
      createdAt: ticket.createdAt.toISOString(),
    },
    workspaceMeta: {
      name: workspace?.name ?? "Unknown",
      status: workspace?.status ?? "unknown",
      planCode: subscription?.planCode ?? "free",
      subscriptionStatus: subscription?.status ?? "active",
      connections: connections.map((c) => ({
        name: c.name,
        provider: c.provider,
        status: c.status,
      })),
    },
    messages: messages.map((m) => ({
      id: m._id.toString(),
      senderId: m.senderId,
      senderType: m.senderType,
      senderName: m.senderName,
      body: m.body,
      isInternalNote: m.isInternalNote,
      attachments: m.attachments,
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

export async function addAdminTicketMessage(params: {
  adminUserId: string;
  adminName: string;
  ticketId: string;
  body: string;
  isInternalNote?: boolean;
}) {
  await connectDB();
  if (!mongoose.isValidObjectId(params.ticketId)) {
    throw new ValidationError("Invalid support ticket ID");
  }

  const ticket = await SupportTicketModel.findById(params.ticketId);
  if (!ticket) {
    throw new NotFoundError("Support ticket not found");
  }

  const isInternalNote = Boolean(params.isInternalNote);
  const message = await SupportMessageModel.create({
    ticketId: ticket._id,
    workspaceId: ticket.workspaceId,
    senderId: params.adminUserId,
    senderType: "support",
    senderName: params.adminName || "DockMore Support",
    body: params.body.trim(),
    isInternalNote,
    attachments: [],
  });

  if (!isInternalNote) {
    ticket.status = "waiting_for_customer";
    ticket.lastMessageAt = new Date();
    await ticket.save();

    await createNotification({
      ownerId: ticket.ownerId,
      workspaceId: ticket.workspaceId,
      type: "support.reply",
      title: `Support reply on ${ticket.ticketNumber}`,
      message: `DockMore Support replied to "${ticket.subject}".`,
      severity: "info",
      actionUrl: "/dashboard/support",
    }).catch(() => undefined);
  }

  await recordActivity({
    userId: params.adminUserId,
    workspaceId: ticket.workspaceId,
    action: isInternalNote ? "admin.support.internal_note" : "admin.support.replied",
    resourceType: "support",
    resourceId: ticket._id.toString(),
    resourceName: ticket.ticketNumber,
    status: "success",
  });

  return {
    id: message._id.toString(),
    senderType: message.senderType,
    senderName: message.senderName,
    body: message.body,
    isInternalNote: message.isInternalNote,
    createdAt: message.createdAt.toISOString(),
  };
}

export async function updateAdminTicket(params: {
  adminUserId: string;
  ticketId: string;
  status?: SupportTicketStatus;
  priority?: SupportTicketPriority;
  assignedAdminId?: string | null;
}) {
  await connectDB();
  if (!mongoose.isValidObjectId(params.ticketId)) {
    throw new ValidationError("Invalid support ticket ID");
  }

  const ticket = await SupportTicketModel.findById(params.ticketId);
  if (!ticket) {
    throw new NotFoundError("Support ticket not found");
  }

  if (params.status) {
    ticket.status = params.status;
    ticket.resolvedAt =
      params.status === "resolved" || params.status === "closed" ? new Date() : null;
  }
  if (params.priority) {
    ticket.priority = params.priority;
  }
  if (params.assignedAdminId !== undefined) {
    ticket.assignedAdminId = params.assignedAdminId;
  }
  await ticket.save();

  await recordActivity({
    userId: params.adminUserId,
    workspaceId: ticket.workspaceId,
    action: "admin.support.updated",
    resourceType: "support",
    resourceId: ticket._id.toString(),
    resourceName: ticket.ticketNumber,
    status: "success",
    details: { status: ticket.status, priority: ticket.priority },
  });

  return {
    id: ticket._id.toString(),
    status: ticket.status,
    priority: ticket.priority,
    assignedAdminId: ticket.assignedAdminId,
  };
}

export async function submitContactForm(input: {
  name: string;
  email: string;
  subject: string;
  message: string;
  category?: string;
}) {
  await connectDB();
  const doc = await ContactSubmissionModel.create({
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    subject: input.subject.trim(),
    message: input.message.trim(),
    category: input.category?.trim() || "general",
    status: "new",
  });

  const submissionId = doc._id.toString();
  const category = input.category?.trim() || "general";
  const adminRecipient =
    process.env.EMAIL_REPLY_TO?.trim() || process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim();

  const emailTasks: Promise<unknown>[] = [
    sendEmail({
      to: doc.email,
      ...buildContactConfirmationTemplate({
        name: doc.name,
        subject: doc.subject,
        submissionId,
      }),
      idempotencyKey: `contact-confirm-${submissionId}`,
      tags: [
        { name: "category", value: "contact_confirmation" },
        { name: "topic", value: sanitizeEmailTagValue(category) },
      ],
    }),
  ];

  if (adminRecipient && !adminRecipient.toLowerCase().endsWith(".example")) {
    emailTasks.push(
      sendEmail({
        to: adminRecipient,
        replyTo: doc.email,
        ...buildContactAdminAlertTemplate({
          name: doc.name,
          email: doc.email,
          subject: doc.subject,
          category,
          message: doc.message,
          submissionId,
        }),
        idempotencyKey: `contact-alert-${submissionId}`,
        tags: [
          { name: "category", value: "contact_alert" },
          { name: "topic", value: sanitizeEmailTagValue(category) },
        ],
      }),
    );
  }

  await Promise.allSettled(emailTasks);

  return {
    id: submissionId,
    submittedAt: doc.createdAt.toISOString(),
  };
}
