import { z } from "zod";

// eSMS Verify generates, sends, expires, rate-limits and checks codes; Veritas never stores OTPs.
// API contract: https://docs.esmsafrica.io/docs/verify/verifications
const GATEWAY_URL = "https://connector-gateway.lovable.dev/udc_esms_africa";

const verificationSchema = z.object({
  verification_id: z.string().min(1),
  expires_at: z.string().min(1),
});

const checkSchema = z.object({
  status: z.enum(["approved", "pending", "failed", "expired", "canceled"]),
  attempts_remaining: z.number().int().nonnegative().optional(),
});

export type CodeCheck = {
  status: "approved" | "pending" | "failed" | "expired" | "canceled";
  attemptsRemaining?: number;
};

function credentials() {
  const gatewayKey = process.env["LOVABLE_API_KEY"];
  const connectionKey = process.env["UDC_ESMS_AFRICA_API_KEY"];
  if (!gatewayKey || !connectionKey) throw new Error("SMS_NOT_CONFIGURED");
  return { gatewayKey, connectionKey };
}

async function post(path: string, body: Record<string, unknown>, idempotencyKey?: string): Promise<unknown> {
  const { gatewayKey, connectionKey } = credentials();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${gatewayKey}`,
    "X-Connection-Api-Key": connectionKey,
    "Content-Type": "application/json",
  };
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  const response = await fetch(`${GATEWAY_URL}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`eSMS Africa [${response.status}]: ${text.slice(0, 500)}`);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error("eSMS Africa returned an invalid response");
  }
}

function verificationResult(value: unknown) {
  const parsed = verificationSchema.parse(value);
  return { verificationId: parsed.verification_id, expiresAt: parsed.expires_at };
}

export async function sendCode(phone: string) {
  const appId = process.env["ESMS_VERIFY_APP_ID"]?.trim();
  const senderId = process.env["ESMS_SENDER_ID"]?.trim();
  const body: Record<string, unknown> = appId
    ? { to: phone, app_id: appId }
    : {
        to: phone,
        channel: "sms",
        code_length: 6,
        expiry_seconds: 600,
        template: "Your Veritas AI verification code is {code}. It expires in {min} minutes.",
        ...(senderId ? { sender_id: senderId } : {}),
      };
  return verificationResult(await post("/v1/verify/start", body, crypto.randomUUID()));
}

export async function resendCode(verificationId: string) {
  return verificationResult(await post(`/v1/verify/${encodeURIComponent(verificationId)}/resend`, {}));
}

export async function checkCode(verificationId: string, code: string): Promise<CodeCheck> {
  let value: unknown;
  try {
    value = await post("/v1/verify/check", { verification_id: verificationId, code });
  } catch (error) {
    // An unknown verification can no longer be checked; ask the user to request a fresh code.
    if (error instanceof Error && error.message.startsWith("eSMS Africa [404]")) return { status: "expired" };
    throw error;
  }
  const parsed = checkSchema.parse(value);
  return {
    status: parsed.status,
    ...(parsed.attempts_remaining === undefined ? {} : { attemptsRemaining: parsed.attempts_remaining }),
  };
}
