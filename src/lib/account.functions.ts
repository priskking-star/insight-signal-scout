import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { requireUser, getSession } from "./server/session.server";

export const listConversations = createServerFn({ method: "GET" }).handler(async () => {
  const u = await requireUser();
  const { data } = await supabaseAdmin
    .from("conversations")
    .select("id, title, file_name, updated_at")
    .eq("user_id", u.id)
    .order("updated_at", { ascending: false })
    .limit(100);
  return data ?? [];
});

export const getConversation = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const u = await requireUser();
    const { data: c } = await supabaseAdmin
      .from("conversations")
      .select("id, title, content, file_name, updated_at")
      .eq("id", data.id)
      .eq("user_id", u.id)
      .maybeSingle();
    if (!c) return null;
    const { data: msgs } = await supabaseAdmin
      .from("messages")
      .select("id, role, content, saved, created_at")
      .eq("conversation_id", c.id)
      .eq("user_id", u.id)
      .order("created_at");
    return { ...c, messages: msgs ?? [] };
  });

export const deleteConversation = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const u = await requireUser();
    await supabaseAdmin.from("conversations").delete().eq("id", data.id).eq("user_id", u.id);
    return { ok: true };
  });

export const toggleSaved = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ id: z.string().uuid(), saved: z.boolean() }).parse(d))
  .handler(async ({ data }) => {
    const u = await requireUser();
    await supabaseAdmin.from("messages").update({ saved: data.saved }).eq("id", data.id).eq("user_id", u.id).eq("role", "assistant");
    return { ok: true };
  });

export const listSaved = createServerFn({ method: "GET" }).handler(async () => {
  const u = await requireUser();
  const { data } = await supabaseAdmin
    .from("messages")
    .select("id, content, created_at, conversation_id, conversations(title)")
    .eq("user_id", u.id)
    .eq("saved", true)
    .order("created_at", { ascending: false })
    .limit(50);
  return (data ?? []).map((m) => ({
    id: m.id,
    content: m.content,
    created_at: m.created_at,
    conversation_id: m.conversation_id,
    title: (m.conversations as { title: string } | null)?.title ?? "Analysis",
  }));
});

export const getUsageToday = createServerFn({ method: "GET" }).handler(async () => {
  const u = await requireUser();
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { count } = await supabaseAdmin.from("ai_usage").select("id", { count: "exact", head: true }).eq("user_id", u.id).gte("created_at", since);
  return { used: count ?? 0, limit: u.daily_limit };
});

export const updateProfile = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ displayName: z.string().trim().max(60) }).parse(d))
  .handler(async ({ data }) => {
    const u = await requireUser();
    await supabaseAdmin.from("app_users").update({ display_name: data.displayName || null }).eq("id", u.id);
    return { ok: true };
  });

export const deleteAllHistory = createServerFn({ method: "POST" }).handler(async () => {
  const u = await requireUser();
  await supabaseAdmin.from("conversations").delete().eq("user_id", u.id);
  return { ok: true };
});

export const logoutEverywhere = createServerFn({ method: "POST" }).handler(async () => {
  const u = await requireUser();
  await supabaseAdmin.from("sessions").update({ revoked_at: new Date().toISOString() }).eq("user_id", u.id).is("revoked_at", null);
  const s = await getSession();
  await s.clear();
  return { ok: true };
});

export const deleteAccount = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ confirm: z.literal("DELETE") }).parse(d))
  .handler(async () => {
    const u = await requireUser();
    await supabaseAdmin.from("app_users").delete().eq("id", u.id);
    const s = await getSession();
    await s.clear();
    return { ok: true };
  });
