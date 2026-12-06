import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth/auth";
import { AuthenticationError } from "@/lib/errors";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  image?: string | null;
  emailVerified: boolean;
}

export interface ServerSessionContext {
  user: AuthenticatedUser;
  session: {
    id: string;
    token: string;
    expiresAt: Date;
    userId: string;
  };
}

export async function getServerSession(
  requestHeaders?: Headers,
): Promise<ServerSessionContext | null> {
  try {
    const auth = await getAuth();
    const hdrs = requestHeaders ?? (await headers());
    const result = await auth.api.getSession({ headers: hdrs });
    if (!result || !result.user || !result.session) {
      return null;
    }

    return {
      user: {
        id: result.user.id,
        email: result.user.email,
        name: result.user.name,
        image: result.user.image,
        emailVerified: result.user.emailVerified,
      },
      session: {
        id: result.session.id,
        token: result.session.token,
        expiresAt: new Date(result.session.expiresAt),
        userId: result.session.userId,
      },
    };
  } catch {
    return null;
  }
}

export async function requireSession(request?: Request): Promise<ServerSessionContext> {
  const session = await getServerSession(request ? request.headers : undefined);
  if (!session) {
    throw new AuthenticationError("Authentication required");
  }
  return session;
}

export async function requirePageSession(): Promise<ServerSessionContext> {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }
  return session;
}
