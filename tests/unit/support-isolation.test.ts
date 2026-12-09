import { describe, expect, it } from "vitest";
import { BlogPostModel } from "@/models/blog-post.model";
import { SupportMessageModel } from "@/models/support-message.model";
import { SupportTicketModel } from "@/models/support-ticket.model";

describe("Support Tenant Isolation and Blog Publication Defaults", () => {
  it("requires workspaceId and ownerId on SupportTicketModel and defaults status to open", () => {
    const ticket = new SupportTicketModel({
      ticketNumber: "DM-261209-ABC123",
      ownerId: "user-1",
      category: "storage_connections",
      subject: "Need help with R2 CORS",
    });

    const validationError = ticket.validateSync();
    expect(validationError?.errors.workspaceId).toBeDefined();
    expect(ticket.status).toBe("open");
  });

  it("requires workspaceId and defaults isInternalNote to false on SupportMessageModel", () => {
    const msg = new SupportMessageModel({
      senderId: "user-1",
      senderType: "customer",
      senderName: "Alice",
      body: "Testing support message",
    });

    const validationError = msg.validateSync();
    expect(validationError?.errors.workspaceId).toBeDefined();
    expect(validationError?.errors.ticketId).toBeDefined();
    expect(msg.isInternalNote).toBe(false);
  });

  it("defaults BlogPostModel to draft with null human review fields", () => {
    const post = new BlogPostModel({
      title: "Draft Title",
      slug: "draft-title",
      authorId: "admin-1",
    });

    expect(post.status).toBe("draft");
    expect(post.publishedAt).toBeNull();
    expect(post.publishedBy).toBeNull();
    expect(post.reviewedBy).toBeNull();
  });
});
