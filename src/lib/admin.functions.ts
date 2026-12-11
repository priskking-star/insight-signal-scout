import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { requireAdmin } from "./server/session.server";

// Admins see accounts, counts and metadata only — never conversation or message content.
export const adminOverview = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdmin();
  const day = new Date(Date.now() - 24 * 3600_000).toISOString();
  const week = new Date(Date.now() - 7 * 24 * 3600_000).toISOString();
  const [users, otp, usage, errors, settings] = await Promise.all([
    supabaseAdmin.from("app_users").select("id, phone_e164, country_code, display_name, status, daily_limit, created_at, last_login_at").order("created_at", { ascending: false }).limit(200),
    supabaseAdmin.from("otp_requests").select("status, purpose, created_at").gte("created_at", week).limit(5000),
    supabaseAdmin.from("ai_usage").select("user_id, input_tokens, output_tokens, created_at").gte("created_at", week).limit(10000),
    supabaseAdmin.from("system_errors").select("id, source, message, created_at").order("created_at", { ascending: false }).limit(50),
    supabaseAdmin.from("app_settings").select("default_daily_limit, registrations_open").eq("id", 1).maybeSingle(),
  ]);
  const o = otp.data ?? [];
  const u = usage.data ?? [];
  const perUser: Record<string, number> = {};
  for (const r of u) perUser[r.user_id] = (perUser[r.user_id] ?? 0) + 1;
  return {
    users: (users.data ?? []).map((x) => ({ ...x, requests7d: perUser[x.id] ?? 0 })),
    otp: {
      sent: o.filter((x) => x.status !== "failed").length,
      verified: o.filter((x) => x.status === "verified").length,
      failed: o.filter((x) => x.status === "failed").length,
      sent24h: o.filter((x) => x.created_at >= day).length,
      registrations: o.filter((x) => x.purpose === "register" && x.status === "verified").length,
    },
    ai: {
      requests7d: u.length,
      requests24h: u.filter((x) => x.created_at >= day).length,
      tokens7d: u.reduce((a, x) => a + x.input_tokens + x.output_tokens, 0),
    },
    errors: errors.data ?? [],
    settings: settings.data ?? { default_daily_limit: 50, registrations_open: true },
  };
});

export const adminSetStatus = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ id: z.string().uuid(), status: z.enum(["active", "suspended"]) }).parse(d))
  .handler(async ({ data }) => {
    const me = await requireAdmin();
    if (me.id === data.id) return { ok: false };
    await supabaseAdmin.from("app_users").update({ status: data.status }).eq("id", data.id);
    if (data.status === "suspended") await supabaseAdmin.from("sessions").update({ revoked_at: new Date().toISOString() }).eq("user_id", data.id).is("revoked_at", null);
    return { ok: true };
  });

export const adminSetLimit = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ id: z.string().uuid(), limit: z.number().int().min(0).max(10000) }).parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    await supabaseAdmin.from("app_users").update({ daily_limit: data.limit }).eq("id", data.id);
    return { ok: true };
  });

export const adminSetSettings = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ defaultDailyLimit: z.number().int().min(0).max(10000), registrationsOpen: z.boolean() }).parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    await supabaseAdmin.from("app_settings").update({ default_daily_limit: data.defaultDailyLimit, registrations_open: data.registrationsOpen }).eq("id", 1);
    return { ok: true };
  });
