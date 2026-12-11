// SMS verification provider: Twilio Verify (https://www.twilio.com/docs/verify/api).
// Twilio generates, stores and expires the code (10 min) and caps attempts; we never see the code.
function creds() {
  const sid = process.env["TWILIO_ACCOUNT_SID"];
  const token = process.env["TWILIO_AUTH_TOKEN"];
  const service = process.env["TWILIO_VERIFY_SERVICE_SID"];
  if (!sid || !token || !service) throw new Error("SMS_NOT_CONFIGURED");
  return { auth: "Basic " + btoa(`${sid}:${token}`), service };
}

async function post(url: string, body: Record<string, string>, auth: string) {
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: auth, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Twilio [${res.status}]: ${text.slice(0, 500)}`);
  return JSON.parse(text) as Record<string, unknown>;
}

export async function sendCode(phone: string) {
  const { auth, service } = creds();
  await post(`https://verify.twilio.com/v2/Services/${service}/Verifications`, { To: phone, Channel: "sms" }, auth);
}

export async function checkCode(phone: string, code: string): Promise<boolean> {
  const { auth, service } = creds();
  try {
    const r = await post(`https://verify.twilio.com/v2/Services/${service}/VerificationCheck`, { To: phone, Code: code }, auth);
    return r["status"] === "approved";
  } catch (e) {
    // 404 = verification expired or max attempts reached
    if (e instanceof Error && e.message.startsWith("Twilio [404]")) return false;
    throw e;
  }
}

/** Optional: block VoIP / non-mobile lines when BLOCK_VOIP_NUMBERS=true (Twilio Lookup v2). */
export async function isBlockedLineType(phone: string): Promise<boolean> {
  if (process.env["BLOCK_VOIP_NUMBERS"] !== "true") return false;
  const { auth } = creds();
  const res = await fetch(`https://lookups.twilio.com/v2/PhoneNumbers/${encodeURIComponent(phone)}?Fields=line_type_intelligence`, {
    headers: { Authorization: auth },
  });
  if (!res.ok) return false;
  const j = (await res.json()) as { line_type_intelligence?: { type?: string } };
  const t = j.line_type_intelligence?.type ?? "";
  return ["nonFixedVoip", "voip", "pager", "uan", "unknown"].includes(t);
}
