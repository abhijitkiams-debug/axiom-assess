import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "crypto";

// Token = base64url( 0x01 | iv(12) | tag(16) | AES-256-GCM(JSON{d,exp?,aid?}) ). The version byte is the AAD.
const VERSION = 1;
let warned = false;

function key(): Buffer {
  const k = process.env.SETTINGS_KEY;
  if (!k && !warned) {
    warned = true;
    console.warn("SETTINGS_KEY is not set; deriving the settings encryption key from AUTH_SECRET. Set SETTINGS_KEY to rotate them independently.");
  }
  if (k && k.length < 32) throw new Error("SETTINGS_KEY must be at least 32 characters");
  const ikm = k || process.env.AUTH_SECRET;
  if (!ikm) throw new Error("SETTINGS_KEY or AUTH_SECRET must be set");
  return Buffer.from(hkdfSync("sha256", ikm, "", k ? "settings-key" : "settings", 32));
}

const aad = (purpose: string) => Buffer.concat([Buffer.from([VERSION]), Buffer.from(purpose, "utf8")]);

/** Encrypt + authenticate `data`. `purpose` is part of the AAD; expiry and actor binding are inside the authenticated payload. */
export function seal(data: unknown, purpose: string, opts: { ttlSec?: number; actorId?: string } = {}): string {
  const payload = JSON.stringify({ d: data, exp: opts.ttlSec === undefined ? undefined : Date.now() + opts.ttlSec * 1000, aid: opts.actorId });
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  c.setAAD(aad(purpose));
  const ct = Buffer.concat([c.update(payload, "utf8"), c.final()]);
  return Buffer.concat([Buffer.from([VERSION]), iv, c.getAuthTag(), ct]).toString("base64url");
}

/** Throws on tamper, expiry, unknown version or actor mismatch. */
export function open<T = unknown>(token: string, purpose: string, opts: { actorId?: string } = {}): T {
  const b = Buffer.from(token, "base64url");
  if (b.length < 30 || b[0] !== VERSION) throw new Error("Invalid token");
  const d = createDecipheriv("aes-256-gcm", key(), b.subarray(1, 13));
  d.setAAD(aad(purpose));
  d.setAuthTag(b.subarray(13, 29));
  let p: { d: T; exp?: number; aid?: string };
  try {
    p = JSON.parse(Buffer.concat([d.update(b.subarray(29)), d.final()]).toString("utf8"));
  } catch {
    throw new Error("Invalid token");
  }
  if (p.exp !== undefined && Date.now() >= p.exp) throw new Error("Token expired");
  if (p.aid !== opts.actorId) throw new Error("Token not valid for this user");
  return p.d;
}

/** The same for a file: 0x01 | iv(12) | tag(16) | bytes. Going through JSON as `seal` does would nearly double it. */
export function sealBytes(data: Uint8Array, purpose: string): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  c.setAAD(aad(purpose));
  const ct = Buffer.concat([c.update(data), c.final()]);
  return Buffer.concat([Buffer.from([VERSION]), iv, c.getAuthTag(), ct]);
}

/** Throws unless these bytes were sealed for this purpose and are unchanged. */
export function openBytes(sealed: Uint8Array, purpose: string): Buffer {
  if (sealed.length < 29 || sealed[0] !== VERSION) throw new Error("Invalid file");
  const d = createDecipheriv("aes-256-gcm", key(), sealed.subarray(1, 13));
  d.setAAD(aad(purpose));
  d.setAuthTag(sealed.subarray(13, 29));
  return Buffer.concat([d.update(sealed.subarray(29)), d.final()]);
}

/** The same for the same value and purpose, to find it again without opening anything. Without the key it can't be undone by trying every value, as a plain hash could. */
export const keyedPrint = (value: string, purpose: string): string =>
  createHmac("sha256", Buffer.from(hkdfSync("sha256", key(), "", `print ${purpose}`, 32))).update(value).digest("base64url");

/** "••••", plus the last 4 characters only for long secrets (API keys); empty when unset. */
export function redact(secret?: string): string {
  if (!secret) return "";
  return "••••" + (secret.length >= 16 ? secret.slice(-4) : "");
}
