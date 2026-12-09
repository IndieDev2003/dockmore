import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import {
  createBlogCategory,
  deleteBlogCategory,
  listBlogCategories,
} from "@/modules/blogs/blog.service";

const createCategorySchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: z.string().trim().max(80).optional(),
  description: z.string().max(300).optional(),
});

export async function GET(request: Request) {
  try {
    await requireAdminPermission("blog_management", request);
    const categories = await listBlogCategories();
    return apiOk({ categories });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireAdminPermission("blog_management", request);
    const body: unknown = await request.json();
    const parsed = createCategorySchema.parse(body);
    const category = await createBlogCategory({
      adminUserId: ctx.user.id,
      ...parsed,
    });
    return apiOk({ category }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const ctx = await requireAdminPermission("blog_management", request);
    const id = new URL(request.url).searchParams.get("id") ?? "";
    const result = await deleteBlogCategory(ctx.user.id, id);
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
