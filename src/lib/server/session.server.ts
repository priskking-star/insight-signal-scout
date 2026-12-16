import { useSession, getRequestIP, getRequestHeader } from "@tanstack/react-start/server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

type SessionData = {
  sid?: string | undefined;
  pending?:
    | {
        phone: string;
        purpose: "register" | "login";
        country: string;
        name?: string;
        verificationId: string;
        expiresAt: string;
      }
    | undefined;
};

export function sessionConfig() {
  const password = process.env["SESSION_SECRET"];
  if (!password) throw new Error("SESSION_SECRET is not configured");
  return {
    password,
    name: "veritas_session",
    maxAge: SESSION_TTL_SECONDS,
    cookie: { sameSite: "none" as const, secure: true, httpOnly: true, path: "/" },
  };
}

export async function getSession() {
  return useSession<SessionData>(sessionConfig());
}

export function clientIp(): string {
  try {
    return getRequestIP({ xForwardedFor: true }) ?? "unknown";
  } catch {
    return "unknown";
  }
}

export function userAgent(): string {
  return (getRequestHeader("user-agent") ?? "").slice(0, 300);
}

export type CurrentUser = {
  id: string;
  phone_e164: string;
  country_code: string;
  display_name: string | null;
  status: string;
  daily_limit: number;
  created_at: string;
  is_admin: boolean;
};

/** Resolves the signed-in user from the encrypted cookie + server-side session row. */
export async function currentUser(): Promise<CurrentUser | null> {
  const session = await getSession();
  const sid = session.data.sid;
  if (!sid) return null;
  const { data: s } = await supabaseAdmin
    .from("sessions")
    .select("user_id, expires_at, revoked_at")
    .eq("id", sid)
    .maybeSingle();
  if (!s || s.revoked_at || new Date(s.expires_at).getTime() < Date.now()) {
    await session.update({ sid: undefined });
    return null;
  }
  const { data: u } = await supabaseAdmin
    .from("app_users")
    .select("id, phone_e164, country_code, display_name, status, daily_limit, created_at")
    .eq("id", s.user_id)
    .maybeSingle();
  if (!u || u.status !== "active") return null;
  const { data: a } = await supabaseAdmin.from("admins").select("user_id").eq("user_id", u.id).maybeSingle();
  return { ...u, is_admin: !!a };
}

export async function requireUser(): Promise<CurrentUser> {
  const u = await currentUser();
  if (!u) throw new Error("UNAUTHORIZED");
  return u;
}

export async function requireAdmin(): Promise<CurrentUser> {
  const u = await requireUser();
  if (!u.is_admin) throw new Error("FORBIDDEN");
  return u;
}

export async function logError(source: string, message: string) {
  console.error(`[${source}] ${message}`);
  await supabaseAdmin.from("system_errors").insert({ source, message: message.slice(0, 2000) });
}
