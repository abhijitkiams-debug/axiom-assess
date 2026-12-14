import { test } from "node:test";
import assert from "node:assert/strict";
import { CalendarDisconnected, GoogleError, SCOPES, authUrl, createEvent, deleteEvent, exchangeCode, isFree, isFreeExcept, moveEvent, refreshAccess } from "../../src/lib/google-calendar";

process.env.GOOGLE_CLIENT_ID = "cid";
process.env.GOOGLE_CLIENT_SECRET = "csecret";
process.env.GOOGLE_REDIRECT_URI = "https://app.example/api/google/oauth/callback";

type Call = { url: string; init?: RequestInit };
function stub(status: number, body: unknown) {
  const calls: Call[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return new Response(status === 204 ? null : typeof body === "string" ? body : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { f, calls };
}
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const s = new Date("2026-12-20T10:00:00Z");
const e = new Date("2026-12-20T10:45:00Z");

test("authUrl asks for offline access, consent, the scopes and the state", () => {
  const u = new URL(authUrl("st-1"));
  assert.equal(u.origin + u.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(u.searchParams.get("access_type"), "offline");
  assert.equal(u.searchParams.get("prompt"), "consent");
  assert.equal(u.searchParams.get("scope"), SCOPES);
  assert.equal(u.searchParams.get("state"), "st-1");
  assert.equal(u.searchParams.get("client_id"), "cid");
  assert.equal(u.searchParams.get("redirect_uri"), process.env.GOOGLE_REDIRECT_URI);
  assert.equal(SCOPES, "openid email https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.freebusy");
});

test("exchangeCode posts the code and reads the email from the id_token", async () => {
  const { f, calls } = stub(200, { refresh_token: "r1", id_token: `h.${b64({ email: "i@x.example" })}.sig` });
  assert.deepEqual(await exchangeCode("c1", f), { refreshToken: "r1", email: "i@x.example" });
  assert.equal(calls[0].url, "https://oauth2.googleapis.com/token");
  const form = new URLSearchParams(String(calls[0].init?.body));
  assert.equal(form.get("grant_type"), "authorization_code");
  assert.equal(form.get("code"), "c1");
});

test("exchangeCode without a refresh token fails", async () => {
  const { f } = stub(200, { id_token: `h.${b64({ email: "i@x.example" })}.sig` });
  await assert.rejects(exchangeCode("c1", f), GoogleError);
});

test("refreshAccess: invalid_grant means disconnected", async () => {
  const ok = stub(200, { access_token: "a1" });
  assert.equal(await refreshAccess("r1", ok.f), "a1");
  const bad = stub(400, { error: "invalid_grant" });
  await assert.rejects(refreshAccess("r1", bad.f), CalendarDisconnected);
});

test("isFree: overlapping busy block → false, adjacent → true", async () => {
  const busy = (start: string, end: string) => stub(200, { calendars: { primary: { busy: [{ start, end }] } } }).f;
  assert.equal(await isFree("a", s, e, busy("2026-12-20T10:30:00Z", "2026-12-20T11:00:00Z")), false);
  assert.equal(await isFree("a", s, e, busy("2026-12-20T10:45:00Z", "2026-12-20T11:00:00Z")), true);
});

test("isFreeExcept: ignores the booking's own event, free and declined events; anything else overlapping is busy", async () => {
  const ev = (id: string, start: string, end: string, extra: object = {}) => ({ id, start: { dateTime: start }, end: { dateTime: end }, ...extra });
  const own = ev("ev1", "2026-12-20T10:00:00Z", "2026-12-20T10:45:00Z");
  const free = ev("ev2", "2026-12-20T10:10:00Z", "2026-12-20T10:20:00Z", { transparency: "transparent" });
  const declined = ev("ev3", "2026-12-20T10:10:00Z", "2026-12-20T10:20:00Z", { attendees: [{ self: true, responseStatus: "declined" }] });
  const { f, calls } = stub(200, { items: [own, free, declined] });
  assert.equal(await isFreeExcept("a", s, e, "ev1", f), true);
  assert.match(calls[0].url, /calendars\/primary\/events\?.*singleEvents=true/);
  assert.match(calls[0].url, /timeMin=2026-12-20T10%3A00%3A00.000Z/);
  const busy = ev("ev4", "2026-12-20T10:30:00Z", "2026-12-20T11:00:00Z");
  assert.equal(await isFreeExcept("a", s, e, "ev1", stub(200, { items: [own, busy] }).f), false);
  const allDay = { id: "ev5", start: { date: "2026-12-20" }, end: { date: "2026-12-21" } };
  assert.equal(await isFreeExcept("a", s, e, "ev1", stub(200, { items: [allDay] }).f), false);
  await assert.rejects(isFreeExcept("a", s, e, "ev1", stub(500, {}).f), GoogleError);
});

test("createEvent asks for a Meet link and invites attendees", async () => {
  const { f, calls } = stub(200, { id: "ev1", hangoutLink: "https://meet.google.com/abc" });
  assert.deepEqual(await createEvent("a", { summary: "x" }, f), { eventId: "ev1", meetUrl: "https://meet.google.com/abc" });
  assert.match(calls[0].url, /calendars\/primary\/events\?conferenceDataVersion=1&sendUpdates=all$/);
  assert.equal((calls[0].init?.headers as Record<string, string>).Authorization, "Bearer a");
});

test("moveEvent reports a missing event; deleteEvent treats gone as done", async () => {
  assert.equal(await moveEvent("a", "ev1", s, e, stub(200, {}).f), "moved");
  assert.equal(await moveEvent("a", "ev1", s, e, stub(404, {}).f), "missing");
  await deleteEvent("a", "ev1", stub(410, {}).f);
  await deleteEvent("a", "ev1", stub(204, "").f);
});

test("Google errors never carry the response body (no token leaks)", async () => {
  const { f } = stub(500, '{"error":"boom","access_token":"ya29.secret"}');
  await assert.rejects(createEvent("ya29.secret", {}, f), (err: Error) => err instanceof GoogleError && !err.message.includes("ya29") && err.message === "Google Calendar error (500)");
});
