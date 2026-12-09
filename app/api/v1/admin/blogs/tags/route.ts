import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import { listBlogTags } from "@/modules/blogs/blog.service";

export async function GET(request: Request) {
  try {
    await requireAdminPermission("blog_management", request);
    const tags = await listBlogTags();
    return apiOk({ tags });
  } catch (error) {
    return handleApiError(error);
  }
}
