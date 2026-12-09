import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export interface ServerContext {
  supabase: SupabaseClient;
  organisationId: string;
  userId: string;
  role: string;
}

export class AuthError extends Error {
  status: 401 | 403;

  constructor(message: string, status: 401 | 403 = 401) {
    super(message);
    this.name = "AuthError";
    this.status = status;
  }
}

export function createServiceClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) {
    throw new Error("Supabase server environment variables are not configured");
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Resolves the caller from the Authorization header.
 *
 * There is no anonymous fallback. A request without a valid token is rejected,
 * so row-level security and the role rules cannot be bypassed by leaving the
 * header off.
 */
export async function getServerContext(request: Request): Promise<ServerContext> {
  const service = createServiceClient();
  const authorization = request.headers.get("authorization");

  if (!authorization?.startsWith("Bearer ")) {
    throw new AuthError("Sign in to continue.");
  }

  const token = authorization.slice("Bearer ".length).trim();
  if (!token) {
    throw new AuthError("Sign in to continue.");
  }

  const { data, error } = await service.auth.getUser(token);
  if (error || !data.user) {
    throw new AuthError("Your session is not valid. Sign in again.");
  }

  const { data: profile, error: profileError } = await service
    .from("profiles")
    .select("organisation_id,role")
    .eq("user_id", data.user.id)
    .maybeSingle();

  if (profileError) throw new Error(profileError.message);
  if (!profile) {
    throw new AuthError("Your account is not assigned to an organisation.", 403);
  }

  return {
    supabase: service,
    organisationId: profile.organisation_id,
    userId: data.user.id,
    role: profile.role,
  };
}

export function authErrorResponse(error: unknown): { message: string; status: number } | null {
  if (error instanceof AuthError) {
    return { message: error.message, status: error.status };
  }
  return null;
}
