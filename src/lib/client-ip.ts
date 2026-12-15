/**
 * The client's address for rate limits and audit (specs/bugs/client-ip-session-revoke).
 * Railway's edge sets x-real-ip; otherwise trust only the right-most x-forwarded-for entry,
 * the one our own proxy appended. The leftmost entry is whatever the client sent.
 */
export function clientIp(h: Pick<Headers, "get">): string | null {
  const real = h.get("x-real-ip")?.trim();
  if (real) return real;
  const last = h.get("x-forwarded-for")?.split(",").pop()?.trim();
  return last || null;
}
