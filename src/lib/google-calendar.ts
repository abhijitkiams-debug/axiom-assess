/** Google Calendar over plain fetch (ADR-005). No db/auth imports; callers pass tokens. Errors never include response bodies. */

export const SCOPES = "openid email https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.freebusy";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const EVENTS = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const TIMEOUT = 10_000;

export class CalendarDisconnected extends Error {
  constructor() { super("Google Calendar is disconnected"); }
}
export class GoogleError extends Error {
  constructor(status: number) { super(`Google Calendar error (${status})`); }
}

export const googleConfigured = () => !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET && !!process.env.GOOGLE_REDIRECT_URI;

const env = (k: string) => process.env[k] ?? "";
const signal = () => AbortSignal.timeout(TIMEOUT);
const bearer = (access: string) => ({ Authorization: `Bearer ${access}`, "Content-Type": "application/json" });

export function authUrl(state: string): string {
  const q = new URLSearchParams({
    client_id: env("GOOGLE_CLIENT_ID"), redirect_uri: env("GOOGLE_REDIRECT_URI"), response_type: "code",
    scope: SCOPES, access_type: "offline", prompt: "consent", include_granted_scopes: "true", state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

async function tokenCall(params: Record<string, string>, f: typeof fetch) {
  const body = new URLSearchParams({ client_id: env("GOOGLE_CLIENT_ID"), client_secret: env("GOOGLE_CLIENT_SECRET"), ...params });
  const r = await f(TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: body.toString(), signal: signal() });
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  return { r, j };
}

export async function exchangeCode(code: string, f: typeof fetch = fetch): Promise<{ refreshToken: string; email: string }> {
  const { r, j } = await tokenCall({ grant_type: "authorization_code", code, redirect_uri: env("GOOGLE_REDIRECT_URI") }, f);
  if (!r.ok || typeof j.refresh_token !== "string" || typeof j.id_token !== "string") throw new GoogleError(r.status);
  // The id_token came straight from Google's token endpoint over TLS, so its payload is trusted for the email only.
  const payload = JSON.parse(Buffer.from(j.id_token.split(".")[1] ?? "", "base64url").toString("utf8") || "{}") as { email?: unknown };
  if (typeof payload.email !== "string") throw new GoogleError(r.status);
  return { refreshToken: j.refresh_token, email: payload.email };
}

export async function refreshAccess(refreshToken: string, f: typeof fetch = fetch): Promise<string> {
  const { r, j } = await tokenCall({ grant_type: "refresh_token", refresh_token: refreshToken }, f);
  if (j.error === "invalid_grant") throw new CalendarDisconnected();
  if (!r.ok || typeof j.access_token !== "string") throw new GoogleError(r.status);
  return j.access_token;
}

type GEvent = { id: string; status?: string; transparency?: string; start?: { dateTime?: string; date?: string }; end?: { dateTime?: string; date?: string }; attendees?: { self?: boolean; responseStatus?: string }[] };
// shortcut: all-day dates are read as IST midnight, fine for India-based interviewers; use the calendar's timeZone if that changes.
const when = (t?: { dateTime?: string; date?: string }) => new Date(t?.dateTime ?? `${t?.date}T00:00:00+05:30`);

/** Like isFree, but ignores one event (the booking being moved): freeBusy merges blocks, so it can't. */
export async function isFreeExcept(access: string, start: Date, end: Date, exceptEventId: string, f: typeof fetch = fetch): Promise<boolean> {
  const q = new URLSearchParams({ timeMin: start.toISOString(), timeMax: end.toISOString(), singleEvents: "true", maxResults: "250" });
  const r = await f(`${EVENTS}?${q}`, { headers: bearer(access), signal: signal() });
  if (!r.ok) throw new GoogleError(r.status);
  const j = (await r.json()) as { items?: GEvent[] };
  return !(j.items ?? []).some((x) =>
    x.id !== exceptEventId && x.status !== "cancelled" && x.transparency !== "transparent" &&
    !x.attendees?.some((a) => a.self && a.responseStatus === "declined") &&
    when(x.start) < end && start < when(x.end));
}

export async function isFree(access: string, start: Date, end: Date, f: typeof fetch = fetch): Promise<boolean> {
  const r = await f("https://www.googleapis.com/calendar/v3/freeBusy", {
    method: "POST", headers: bearer(access), signal: signal(),
    body: JSON.stringify({ timeMin: start.toISOString(), timeMax: end.toISOString(), items: [{ id: "primary" }] }),
  });
  if (!r.ok) throw new GoogleError(r.status);
  const j = (await r.json()) as { calendars?: { primary?: { busy?: { start: string; end: string }[] } } };
  return !(j.calendars?.primary?.busy ?? []).some((b) => new Date(b.start) < end && start < new Date(b.end));
}

export async function createEvent(access: string, body: object, f: typeof fetch = fetch): Promise<{ eventId: string; meetUrl: string | null }> {
  const r = await f(`${EVENTS}?conferenceDataVersion=1&sendUpdates=all`, { method: "POST", headers: bearer(access), body: JSON.stringify(body), signal: signal() });
  if (!r.ok) throw new GoogleError(r.status);
  const j = (await r.json()) as { id?: string; hangoutLink?: string };
  if (!j.id) throw new GoogleError(r.status);
  return { eventId: j.id, meetUrl: j.hangoutLink ?? null };
}

export async function moveEvent(access: string, eventId: string, start: Date, end: Date, f: typeof fetch = fetch): Promise<"moved" | "missing"> {
  const r = await f(`${EVENTS}/${encodeURIComponent(eventId)}?sendUpdates=all`, {
    method: "PATCH", headers: bearer(access), signal: signal(),
    body: JSON.stringify({ start: { dateTime: start.toISOString() }, end: { dateTime: end.toISOString() } }),
  });
  if (r.status === 404 || r.status === 410) return "missing";
  if (!r.ok) throw new GoogleError(r.status);
  return "moved";
}

export async function deleteEvent(access: string, eventId: string, f: typeof fetch = fetch): Promise<void> {
  const r = await f(`${EVENTS}/${encodeURIComponent(eventId)}?sendUpdates=all`, { method: "DELETE", headers: bearer(access), signal: signal() });
  if (!r.ok && r.status !== 404 && r.status !== 410) throw new GoogleError(r.status);
}

export async function revoke(refreshToken: string, f: typeof fetch = fetch): Promise<void> {
  try {
    await f("https://oauth2.googleapis.com/revoke", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: refreshToken }).toString(), signal: signal() });
  } catch { /* best effort: the row is deleted either way */ }
}
