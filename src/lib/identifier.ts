/** Sign-in identifier: contains "@" -> email (trimmed, lower-case); else login ID (same normalisation as makeLoginId). */
export function parseIdentifier(raw: string): { email: string } | { loginId: string } {
  const s = raw.trim();
  if (!s) throw new Error("Identifier is required");
  return s.includes("@") ? { email: s.toLowerCase() } : { loginId: s.replace(/\s+/g, "").toUpperCase() };
}
