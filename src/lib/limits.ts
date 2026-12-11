// Rate-limit rules for OTP sending (pure, so they are unit-tested).
export const OTP_RULES = {
  resendCooldownSec: 60,
  perPhonePerHour: 5,
  perIpPerHour: 10,
  perIpPerDay: 30,
  maxVerifyAttempts: 5,
};

export type OtpHistory = { phoneTimes: number[]; ipTimes: number[] };

export function otpDecision(h: OtpHistory, now: number): { ok: true } | { ok: false; reason: string; retryAfterSec: number } {
  const hour = 3600_000, day = 24 * hour;
  const lastPhone = Math.max(0, ...h.phoneTimes);
  const sinceLast = (now - lastPhone) / 1000;
  if (lastPhone && sinceLast < OTP_RULES.resendCooldownSec)
    return { ok: false, reason: "Please wait before requesting another code.", retryAfterSec: Math.ceil(OTP_RULES.resendCooldownSec - sinceLast) };
  if (h.phoneTimes.filter((t) => now - t < hour).length >= OTP_RULES.perPhonePerHour)
    return { ok: false, reason: "Too many codes requested for this number. Try again later.", retryAfterSec: 3600 };
  if (h.ipTimes.filter((t) => now - t < hour).length >= OTP_RULES.perIpPerHour || h.ipTimes.filter((t) => now - t < day).length >= OTP_RULES.perIpPerDay)
    return { ok: false, reason: "Too many requests from your network. Try again later.", retryAfterSec: 3600 };
  return { ok: true };
}
