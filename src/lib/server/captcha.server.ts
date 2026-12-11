// Proof-of-work CAPTCHA: the server issues a signed challenge; the browser must find a nonce
// whose SHA-256(challenge + nonce) starts with DIFFICULTY hex zeros. Costs a bot CPU per request.
export const POW_DIFFICULTY = 4;
const TTL_MS = 5 * 60 * 1000;

async function hmac(data: string): Promise<string> {
  const secret = process.env["SESSION_SECRET"] ?? "";
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function issueChallenge() {
  const rand = crypto.randomUUID();
  const issued = Date.now();
  const payload = `${rand}.${issued}`;
  return { challenge: `${payload}.${await hmac(payload)}`, difficulty: POW_DIFFICULTY };
}

const used = new Set<string>();

export async function verifyChallenge(challenge: string, nonce: string): Promise<boolean> {
  const parts = challenge.split(".");
  if (parts.length !== 3) return false;
  const [rand, issued, sig] = parts as [string, string, string];
  if ((await hmac(`${rand}.${issued}`)) !== sig) return false;
  if (Date.now() - Number(issued) > TTL_MS) return false;
  if (used.has(rand)) return false;
  const h = await sha256Hex(challenge + nonce);
  if (!h.startsWith("0".repeat(POW_DIFFICULTY))) return false;
  used.add(rand);
  if (used.size > 5000) used.clear();
  return true;
}
