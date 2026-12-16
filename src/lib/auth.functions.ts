import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getSession, clientIp, userAgent, currentUser, logError, SESSION_TTL_SECONDS } from "./server/session.server";
import { issueChallenge, verifyChallenge } from "./server/captcha.server";
import { sendCode, checkCode, resendCode, type CodeCheck } from "./server/sms.server";
import { toE164 } from "./phone";
import { OTP_RULES } from "./limits";

type Result<T = {}> = ({ ok: true } & T) | { ok: false; error: string; retryAfterSec?: number };

export const getChallenge = createServerFn({ method: "GET" }).handler(async () => issueChallenge());

export const getMe = createServerFn({ method: "GET" }).handler(async () => currentUser());

export const getPending = createServerFn({ method: "GET" }).handler(async () => {
  const s = await getSession();
  const p = s.data.pending;
  return p ? { phone: p.phone, purpose: p.purpose } : null;
});

const captcha = { challenge: z.string().max(300), nonce: z.string().max(40) };

async function dispatch(
  phone: string,
  purpose: string,
  existingVerificationId?: string,
): Promise<Result<{ cooldownSec: number; verificationId: string; expiresAt: string }>> {
  const ip = clientIp();
  let verification: { verificationId: string; expiresAt: string };
  try {
    verification = existingVerificationId ? await resendCode(existingVerificationId) : await sendCode(phone);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await supabaseAdmin.from("otp_requests").insert({ phone_e164: phone, ip, purpose, status: "failed" });
    await logError("sms", msg);
    if (msg === "SMS_NOT_CONFIGURED") return { ok: false, error: "SMS verification is not configured yet. The site owner must connect eSMS Africa." };
    return { ok: false, error: "We couldn't send a code to this number. Check it and try again." };
  }
  await supabaseAdmin.from("otp_requests").insert({ phone_e164: phone, ip, purpose, status: "sent" });
  return { ok: true, cooldownSec: OTP_RULES.resendCooldownSec, ...verification };
}

export const requestOtp = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        purpose: z.enum(["register", "login"]),
        country: z.string().length(2),
        phone: z.string().min(3).max(30),
        name: z.string().trim().max(60).optional(),
        ...captcha,
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<Result<{ phone: string; cooldownSec: number }>> => {
    if (!(await verifyChallenge(data.challenge, data.nonce))) return { ok: false, error: "Security check failed. Please try again." };
    const phone = toE164(data.country, data.phone);
    if (!phone) return { ok: false, error: "That phone number isn't valid for the selected country." };
    const { data: existing } = await supabaseAdmin.from("app_users").select("id, status").eq("phone_e164", phone).maybeSingle();
    if (data.purpose === "register") {
      const { data: settings } = await supabaseAdmin.from("app_settings").select("registrations_open").eq("id", 1).maybeSingle();
      if (settings && !settings.registrations_open) return { ok: false, error: "New registrations are temporarily closed." };
      if (existing) return { ok: false, error: "An account with this number already exists. Please log in instead." };
    } else {
      if (!existing) return { ok: false, error: "No account found for this number. Please register first." };
      if (existing.status !== "active") return { ok: false, error: "This account has been suspended." };
    }
    const r = await dispatch(phone, data.purpose);
    if (!r.ok) return r;
    const s = await getSession();
    await s.update({
      ...s.data,
      pending: {
        phone,
        purpose: data.purpose,
        country: data.country.toUpperCase(),
        verificationId: r.verificationId,
        expiresAt: r.expiresAt,
        ...(data.name ? { name: data.name } : {}),
      },
    });
    return { ok: true, phone, cooldownSec: r.cooldownSec };
  });

export const resendOtp = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object(captcha).parse(d))
  .handler(async ({ data }): Promise<Result<{ cooldownSec: number }>> => {
    if (!(await verifyChallenge(data.challenge, data.nonce))) return { ok: false, error: "Security check failed. Please try again." };
    const s = await getSession();
    const p = s.data.pending;
    if (!p?.verificationId) return { ok: false, error: "Your verification session expired. Start again." };
    const r = await dispatch(p.phone, p.purpose, p.verificationId);
    if (!r.ok) return r;
    await s.update({ ...s.data, pending: { ...p, verificationId: r.verificationId, expiresAt: r.expiresAt } });
    return { ok: true, cooldownSec: r.cooldownSec };
  });

export const verifyOtp = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ code: z.string().regex(/^\d{4,8}$/) }).parse(d))
  .handler(async ({ data }): Promise<Result<{ isNew: boolean }>> => {
    const s = await getSession();
    const p = s.data.pending;
    if (!p?.verificationId) return { ok: false, error: "Your verification session expired. Start again." };
    const { data: last } = await supabaseAdmin
      .from("otp_requests")
      .select("id, attempts, status, created_at")
      .eq("phone_e164", p.phone)
      .eq("status", "sent")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const expiresAt = Date.parse(p.expiresAt);
    if (!last || !Number.isFinite(expiresAt) || Date.now() > expiresAt) return { ok: false, error: "This code has expired. Request a new one." };
    if (last.attempts >= OTP_RULES.maxVerifyAttempts) return { ok: false, error: "Too many incorrect attempts. Request a new code." };
    await supabaseAdmin.from("otp_requests").update({ attempts: last.attempts + 1 }).eq("id", last.id);
    let check: CodeCheck;
    try {
      check = await checkCode(p.verificationId, data.code);
    } catch (e) {
      await logError("sms-verify", e instanceof Error ? e.message : String(e));
      return { ok: false, error: "Verification service unavailable. Try again shortly." };
    }
    if (check.status === "expired" || check.status === "canceled") return { ok: false, error: "This code has expired. Request a new one." };
    if (check.status === "failed") return { ok: false, error: "Too many incorrect attempts. Request a new code." };
    if (check.status !== "approved") {
      const localLeft = OTP_RULES.maxVerifyAttempts - last.attempts - 1;
      const left = check.attemptsRemaining ?? localLeft;
      return { ok: false, error: left > 0 ? `Incorrect code. ${left} attempt${left === 1 ? "" : "s"} left.` : "Too many incorrect attempts. Request a new code." };
    }
    await supabaseAdmin.from("otp_requests").update({ status: "verified" }).eq("id", last.id);

    let userId: string;
    let isNew = false;
    const { data: existing } = await supabaseAdmin.from("app_users").select("id, status").eq("phone_e164", p.phone).maybeSingle();
    if (existing) {
      if (existing.status !== "active") return { ok: false, error: "This account has been suspended." };
      userId = existing.id;
    } else {
      if (p.purpose !== "register") return { ok: false, error: "No account found for this number." };
      const { data: settings } = await supabaseAdmin.from("app_settings").select("default_daily_limit").eq("id", 1).maybeSingle();
      const { data: created, error } = await supabaseAdmin
        .from("app_users")
        .insert({ phone_e164: p.phone, country_code: p.country, display_name: p.name ?? null, daily_limit: settings?.default_daily_limit ?? 50 })
        .select("id")
        .single();
      if (error || !created) return { ok: false, error: "An account with this number already exists. Please log in." };
      userId = created.id;
      isNew = true;
    }
    const admins = (process.env["ADMIN_PHONES"] ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    if (admins.includes(p.phone)) await supabaseAdmin.from("admins").upsert({ user_id: userId });
    await supabaseAdmin.from("app_users").update({ last_login_at: new Date().toISOString() }).eq("id", userId);
    const { data: sess } = await supabaseAdmin
      .from("sessions")
      .insert({ user_id: userId, ip: clientIp(), user_agent: userAgent(), expires_at: new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString() })
      .select("id")
      .single();
    if (!sess) return { ok: false, error: "Could not start your session." };
    await s.update({ sid: sess.id, pending: undefined });
    return { ok: true, isNew };
  });

export const logout = createServerFn({ method: "POST" }).handler(async () => {
  const s = await getSession();
  if (s.data.sid) await supabaseAdmin.from("sessions").update({ revoked_at: new Date().toISOString() }).eq("id", s.data.sid);
  await s.clear();
  return { ok: true };
});
