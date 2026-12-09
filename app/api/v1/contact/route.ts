import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { enforceApiRateLimit } from "@/lib/security/rate-limit";
import { submitContactForm } from "@/modules/support/support.service";

const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  subject: z.string().trim().min(3).max(200),
  message: z.string().trim().min(10).max(5000),
  category: z.string().trim().max(60).optional(),
  website: z.string().optional(), // Honeypot field
});

export async function POST(request: Request) {
  try {
    await enforceApiRateLimit(request, "public-contact", undefined, {
      limit: 5,
      windowSeconds: 300,
    });
    const body: unknown = await request.json();
    const parsed = contactSchema.parse(body);

    // Silently accept bot honeypot submissions without persisting
    if (parsed.website && parsed.website.trim().length > 0) {
      return apiOk({ submitted: true });
    }

    const result = await submitContactForm({
      name: parsed.name,
      email: parsed.email,
      subject: parsed.subject,
      message: parsed.message,
      category: parsed.category,
    });

    return apiOk({ submitted: true, ...result }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
