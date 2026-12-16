import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkCode, resendCode, sendCode } from "@/lib/server/sms.server";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function firstCall(fetchMock: ReturnType<typeof vi.fn>) {
  const call = fetchMock.mock.calls[0] as [string, RequestInit] | undefined;
  if (!call) throw new Error("Expected fetch to be called");
  return call;
}

describe("eSMS Verify integration", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.stubEnv("LOVABLE_API_KEY", "gateway-test");
    vi.stubEnv("UDC_ESMS_AFRICA_API_KEY", "connection-test");
    vi.stubEnv("ESMS_VERIFY_APP_ID", "");
    vi.stubEnv("ESMS_SENDER_ID", "");
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("starts a six-digit, ten-minute verification without exposing a sandbox code", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ verification_id: "ver_123", expires_at: "2026-12-16T18:00:00+00:00", sandbox_code: "123456" }, 201),
    );

    await expect(sendCode("+254712345678")).resolves.toEqual({
      verificationId: "ver_123",
      expiresAt: "2026-12-16T18:00:00+00:00",
    });
    const [url, init] = firstCall(fetchMock);
    expect(url).toBe("https://connector-gateway.lovable.dev/udc_esms_africa/v1/verify/start");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      Authorization: "Bearer gateway-test",
      "X-Connection-Api-Key": "connection-test",
      "Content-Type": "application/json",
    });
    expect(JSON.parse(String(init.body))).toMatchObject({
      to: "+254712345678",
      channel: "sms",
      code_length: 6,
      expiry_seconds: 600,
    });
    expect(String((init.headers as Record<string, string>)["Idempotency-Key"])).not.toBe("");
  });

  it("uses a configured Verify App instead of inline policy fields", async () => {
    vi.stubEnv("ESMS_VERIFY_APP_ID", "vera_123");
    fetchMock.mockResolvedValue(jsonResponse({ verification_id: "ver_app", expires_at: "2026-12-16T18:00:00+00:00" }, 201));

    await sendCode("+233201234567");
    const [, init] = firstCall(fetchMock);
    expect(JSON.parse(String(init.body))).toEqual({ to: "+233201234567", app_id: "vera_123" });
  });

  it("resends on the existing verification", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ verification_id: "ver_123", expires_at: "2026-12-16T18:10:00+00:00" }));

    await expect(resendCode("ver_123")).resolves.toEqual({
      verificationId: "ver_123",
      expiresAt: "2026-12-16T18:10:00+00:00",
    });
    expect(firstCall(fetchMock)[0]).toBe(
      "https://connector-gateway.lovable.dev/udc_esms_africa/v1/verify/ver_123/resend",
    );
  });

  it("checks by verification id and returns provider attempt status", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ status: "pending", verification_id: "ver_123", attempts_remaining: 3 }));

    await expect(checkCode("ver_123", "482193")).resolves.toEqual({ status: "pending", attemptsRemaining: 3 });
    const [url, init] = firstCall(fetchMock);
    expect(url).toBe("https://connector-gateway.lovable.dev/udc_esms_africa/v1/verify/check");
    expect(JSON.parse(String(init.body))).toEqual({ verification_id: "ver_123", code: "482193" });
  });

  it("treats an unknown verification as expired", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ code: "not_found" }, 404));
    await expect(checkCode("ver_missing", "482193")).resolves.toEqual({ status: "expired" });
  });

  it("surfaces provider failures without making a second request", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ code: "insufficient_balance" }, 402));
    await expect(sendCode("+254712345678")).rejects.toThrow("eSMS Africa [402]");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not call the provider when the connection is missing", async () => {
    vi.stubEnv("UDC_ESMS_AFRICA_API_KEY", "");
    await expect(sendCode("+254712345678")).rejects.toThrow("SMS_NOT_CONFIGURED");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
