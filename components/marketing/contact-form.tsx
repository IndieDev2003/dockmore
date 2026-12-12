"use client";

import { useForm } from "@tanstack/react-form";
import { useState } from "react";
import { toast } from "sonner";
import { FormFieldError } from "@/components/forms/field-error";
import { Button } from "@/components/ui/button";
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

export function ContactForm() {
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const form = useForm({
    defaultValues: {
      name: "",
      email: "",
      category: "general",
      subject: "",
      message: "",
      website: "",
    },
    onSubmit: async ({ value }) => {
      setStatusMessage(null);
      try {
        await apiFetch("/api/v1/contact", {
          method: "POST",
          body: JSON.stringify({
            name: value.name.trim(),
            email: value.email.trim(),
            category: value.category,
            subject: value.subject.trim(),
            message: value.message.trim(),
            website: value.website,
          }),
        });
        toast.success("Message received. Our team will respond via email.");
        setStatusMessage("Thank you. Your inquiry has been recorded and our team will reply soon.");
        form.reset();
      } catch (error) {
        const msg = error instanceof Error ? error.message : "Failed to submit inquiry";
        toast.error(msg);
        setStatusMessage(msg);
      }
    },
  });

  return (
    <form.Subscribe selector={(s) => s.isSubmitting}>
      {(isSubmitting) => (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            void form.handleSubmit();
          }}
          className="space-y-4"
        >
          <form.Field
            name="name"
            validators={{
              onChange: ({ value }) => {
                const trimmed = value.trim();
                if (trimmed.length < 2) return "Full name must be at least 2 characters";
                if (trimmed.length > 120) return "Full name must be 120 characters or fewer";
                return undefined;
              },
            }}
          >
            {(field) => (
              <div className="space-y-1.5">
                <Label htmlFor="contact-name">
                  Full name <span aria-hidden="true">*</span>
                </Label>
                <Input
                  id="contact-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  required
                  minLength={2}
                  maxLength={120}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  disabled={isSubmitting}
                />
                <FormFieldError meta={field.state.meta} />
              </div>
            )}
          </form.Field>

          <form.Field
            name="email"
            validators={{
              onChange: ({ value }) => {
                const trimmed = value.trim();
                if (!trimmed) return "Email address is required";
                if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
                  return "Enter a valid email address";
                }
                return undefined;
              },
            }}
          >
            {(field) => (
              <div className="space-y-1.5">
                <Label htmlFor="contact-email">
                  Email address <span aria-hidden="true">*</span>
                </Label>
                <Input
                  id="contact-email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  spellCheck={false}
                  required
                  maxLength={160}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  disabled={isSubmitting}
                />
                <FormFieldError meta={field.state.meta} />
              </div>
            )}
          </form.Field>

          <form.Field name="category">
            {(field) => (
              <div className="space-y-1.5">
                <Label htmlFor="contact-category">Topic</Label>
                <Select
                  value={field.state.value}
                  onValueChange={(v) => field.handleChange(v ?? "general")}
                >
                  <SelectTrigger id="contact-category" className="w-full">
                    <SelectValue placeholder="Select a topic" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="general">General question</SelectItem>
                    <SelectItem value="billing">Billing &amp; subscriptions</SelectItem>
                    <SelectItem value="security">Security &amp; privacy</SelectItem>
                    <SelectItem value="providers">Storage providers</SelectItem>
                    <SelectItem value="support">Technical support</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </form.Field>

          <form.Field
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
                <Label htmlFor="contact-subject">
                  Subject <span aria-hidden="true">*</span>
                </Label>
                <Input
                  id="contact-subject"
                  name="subject"
                  type="text"
                  required
                  minLength={3}
                  maxLength={200}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  disabled={isSubmitting}
                />
                <FormFieldError meta={field.state.meta} />
              </div>
            )}
          </form.Field>

          <form.Field
            name="message"
            validators={{
              onChange: ({ value }) => {
                const trimmed = value.trim();
                if (trimmed.length < 10) return "Message must be at least 10 characters";
                if (trimmed.length > 5000) return "Message must be 5000 characters or fewer";
                return undefined;
              },
            }}
          >
            {(field) => (
              <div className="space-y-1.5">
                <Label htmlFor="contact-message">
                  Message <span aria-hidden="true">*</span>
                </Label>
                <Textarea
                  id="contact-message"
                  name="message"
                  required
                  minLength={10}
                  maxLength={5000}
                  rows={5}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  disabled={isSubmitting}
                />
                <FormFieldError meta={field.state.meta} />
              </div>
            )}
          </form.Field>

          {/* Accessible spam honeypot */}
          <form.Field name="website">
            {(field) => (
              <div className="sr-only" aria-hidden="true">
                <label htmlFor="contact-website">Website</label>
                <input
                  id="contact-website"
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </div>
            )}
          </form.Field>

          {statusMessage && (
            <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
              {statusMessage}
            </p>
          )}

          <Button type="submit" disabled={isSubmitting} className="w-full sm:w-auto">
            {isSubmitting ? "Sending..." : "Send Message"}
          </Button>
        </form>
      )}
    </form.Subscribe>
  );
}
