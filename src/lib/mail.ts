import nodemailer from "nodemailer";
import { z } from "zod";
import { prisma } from "./db";
import { getEmailSettings } from "./settings";
import { writeSheet } from "./sheets";
import type { CredentialRow } from "./credentials";

export const BATCH_SIZE = 20;
export const SEND_TIMEOUT_MS = 20_000;
export const MAX_SEND = 5000;

export type Message = {
  kind: "credentials-student" | "credentials-college" | "test" | "test-open" | "next-round" | "interview";
  to: string; subject: string; text: string; html: string;
  attachment?: Buffer;
  userId?: string; collegeId?: string;
};
export const DAILY_COLLEGE_CAP = 6000;
export type Transport = { sendMail(o: Record<string, unknown>): Promise<unknown>; verify?(): Promise<unknown> };

/** Idempotency key. College mails include the college, so two colleges sharing one contact don't skip each other. */
export const dedupeKey = (m: { kind: string; to: string; collegeId?: string | null }) => (m.kind === "credentials-college" ? `${m.kind}|${m.collegeId ?? ""}|${m.to}` : `${m.kind}|${m.to}`);

/** Strict single-address check for anything that becomes a To header. */
export const isValidRecipient = (s: string) => s.length <= 200 && !/[\s,;<>]/.test(s) && z.string().email().safeParse(s).success;

/** Generic, safe-to-show category for an SMTP failure; the detail stays in EmailLog only. */
export function mailErrorCategory(detail: string): string {
  if (/^Mailjet (401|403)/.test(detail)) return "Mailjet rejected the API key. Check MAILJET_API_KEY and MAILJET_SECRET_KEY.";
  if (/^Mailjet/.test(detail)) return "Mailjet couldn't send the message. Check that the sender address is validated in Mailjet.";
  if (/EAUTH|auth|535|534/i.test(detail)) return "The mail server rejected the username or password. Check Settings.";
  if (/TLS|SSL|certificate|EPROTOCOL|STARTTLS/i.test(detail)) return "The secure connection to the mail server failed. Check the security setting.";
  if (/ECONN|ENOTFOUND|ETIMEDOUT|EDNS|ESOCKET|Timed out|timeout|EHOST|ENET/i.test(detail)) return "Couldn't connect to the mail server. Check Settings.";
  return "The mail server couldn't send the message. Check Settings.";
}
/** EmailLog access, injectable for tests. Entries never carry a body or a password. */
export type MailLog = {
  sentTo(batchKey: string): Promise<Set<string>>; // "kind|recipient" already sent
  add(e: { kind: string; recipient: string; subject: string; status: "sent" | "failed"; error?: string; actorId?: string; userId?: string; collegeId?: string; batchKey: string }): Promise<void>;
};

/** Strip CR/LF so a name or subject can never add a header. */
export const cleanHeader = (s: string) => s.replace(/[\r\n]+/g, " ").trim();
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function buildStudentEmail(s: Pick<CredentialRow, "name" | "loginId" | "password">, baseUrl: string, testName?: string) {
  const link = `${baseUrl}/login`;
  const subject = cleanHeader(testName ? `Your login for ${testName}` : "Your test login");
  const invite = "You're invited to take";
  const lines = [`Hello ${cleanHeader(s.name)},`, "", ...(testName ? [`${invite} ${cleanHeader(testName)}.`, ""] : []), `Login ID: ${s.loginId}`, `Temporary password: ${s.password}`, `Sign in: ${link}`, "", "The first time you sign in, you'll choose your own password.", "Find a quiet spot and a steady connection before you start.", "", "Good luck,", "The hiring team"];
  const html = `<p>Hello ${esc(s.name)},</p>${testName ? `<p>${invite} <b>${esc(testName)}</b>.</p>` : ""}<p>Login ID: <b>${esc(s.loginId)}</b><br>Temporary password: <b>${esc(s.password)}</b><br>Sign in: <a href="${esc(link)}">${esc(link)}</a></p><p>The first time you sign in, you'll choose your own password. Find a quiet spot and a steady connection before you start.</p><p>Good luck,<br>The hiring team</p>`;
  return { subject, text: lines.join("\n"), html };
}

export async function buildCollegeEmail(college: { name: string; code: string }, students: CredentialRow[], baseUrl: string) {
  const attachment = await writeSheet(["Name", "Roll number", "Login ID", "Email", "Temporary password"], students.map((s) => [s.name, s.rollNumber ?? "", s.loginId, s.email ?? "", s.password]));
  const n = `${students.length} ${students.length === 1 ? "student" : "students"}`;
  const subject = cleanHeader(`Login details for ${college.name} students`);
  const text = `Attached are login details for ${n} of ${cleanHeader(college.name)} (${college.code}). Please share each student's row with them.\nStudents sign in at ${baseUrl}/login and choose their own password the first time.\n\nThank you,\nThe hiring team`;
  const html = `<p>Attached are login details for ${n} of ${esc(college.name)} (${esc(college.code)}). Please share each student's row with them.</p><p>Students sign in at <a href="${esc(baseUrl)}/login">${esc(baseUrl)}/login</a> and choose their own password the first time.</p><p>Thank you,<br>The hiring team</p>`;
  return { subject, text, html, attachment };
}

export const dbLog: MailLog = {
  sentTo: async (batchKey) => new Set((await prisma.emailLog.findMany({ where: { batchKey, status: "sent" }, select: { kind: true, recipient: true, collegeId: true } })).map((r) => dedupeKey({ kind: r.kind, to: r.recipient, collegeId: r.collegeId }))),
  add: async (e) => void (await prisma.emailLog.create({ data: e })),
};

export class MailConfigError extends Error {}

/** Mailjet's Send API v3.1 over HTTPS (specs/features/notify-students): works where outbound SMTP is blocked. */
export function mailjetTransport(apiKey: string, secretKey: string, sender: { email: string; name?: string }, f: typeof fetch = fetch): Transport {
  const auth = `Basic ${Buffer.from(`${apiKey}:${secretKey}`).toString("base64")}`;
  const call = async (url: string, init: RequestInit) => {
    const r = await f(url, { ...init, headers: { authorization: auth, accept: "application/json", "content-type": "application/json" } });
    if (!r.ok) {
      const j = (await r.json().catch(() => ({}))) as { ErrorMessage?: string; Messages?: { Errors?: { ErrorMessage?: string }[] }[] };
      const why = j.Messages?.[0]?.Errors?.[0]?.ErrorMessage ?? j.ErrorMessage ?? r.statusText;
      throw new Error(`Mailjet ${r.status}: ${why}`.slice(0, 300));
    }
    return r;
  };
  return {
    sendMail: (o) => {
      const atts = o.attachments as { filename: string; content: Buffer }[] | undefined;
      return call("https://api.mailjet.com/v3.1/send", {
        method: "POST",
        body: JSON.stringify({
          Messages: [{
            From: { Email: sender.email, ...(sender.name && { Name: sender.name }) }, To: [{ Email: o.to }], Subject: o.subject, TextPart: o.text, HTMLPart: o.html,
            ...(atts?.length && { Attachments: atts.map((a) => ({ ContentType: "application/octet-stream", Filename: a.filename, Base64Content: a.content.toString("base64") })) }),
          }],
        }),
      });
    },
    verify: () => call("https://api.mailjet.com/v3/REST/sender?Limit=1", { method: "GET" }),
  };
}

/** The mail transport: Mailjet when MAILJET_API_KEY and MAILJET_SECRET_KEY are set, else the saved SMTP settings. Throws MailConfigError (clear message) when neither is usable. */
export async function smtpTransport(): Promise<{ transport: Transport; from: string }> {
  const s = await getEmailSettings();
  const key = process.env.MAILJET_API_KEY?.trim();
  const secret = process.env.MAILJET_SECRET_KEY?.trim();
  if (key && secret) {
    const email = cleanHeader(s?.fromAddress || process.env.MAIL_FROM_ADDRESS || "");
    if (!email) throw new MailConfigError("Mailjet is on, but there's no sender address. Set MAIL_FROM_ADDRESS, or the From address in Settings, to a sender validated in Mailjet.");
    const name = cleanHeader(s?.fromName || process.env.MAIL_FROM_NAME || "").replace(/["\\]/g, "") || undefined;
    return { transport: mailjetTransport(key, secret, { email, ...(name && { name }) }), from: email };
  }
  if (!s) throw new MailConfigError("Email is not configured. Ask the Company Admin to set it up in Settings.");
  if (s.secretUnreadable) throw new MailConfigError("The saved email password can't be read. Re-enter it in Settings.");
  const t = nodemailer.createTransport({
    host: s.host, port: s.port, secure: s.security === "tls", requireTLS: s.security === "starttls", ignoreTLS: s.security === "none",
    auth: s.user ? { user: s.user, pass: s.password } : undefined,
    connectionTimeout: SEND_TIMEOUT_MS, greetingTimeout: SEND_TIMEOUT_MS, socketTimeout: SEND_TIMEOUT_MS,
  });
  const from = s.fromName ? `"${cleanHeader(s.fromName).replace(/["\\]/g, "")}" <${cleanHeader(s.fromAddress)}>` : cleanHeader(s.fromAddress);
  return { transport: { sendMail: (o) => t.sendMail({ ...o, from }), verify: () => t.verify() }, from };
}

const withTimeout = <T>(p: Promise<T>) => {
  let t: NodeJS.Timeout;
  return Promise.race([p, new Promise<never>((_, rej) => { t = setTimeout(() => rej(new Error("Timed out sending.")), SEND_TIMEOUT_MS); })]).finally(() => clearTimeout(t));
};

/** Sends in batches of 20; skips recipients already `sent` for `batchKey`. Logs per recipient. */
export async function sendBatch(
  messages: Message[],
  { batchKey, actorId }: { batchKey: string; actorId?: string },
  deps: { transport: Transport; log?: MailLog },
): Promise<{ sent: string[]; failed: { recipient: string; error: string }[]; skipped: number }> {
  const log = deps.log ?? dbLog;
  const transport = deps.transport;
  const done = await log.sentTo(batchKey);
  // shortcut: a send that times out may still have been delivered; the retry would then send it twice. Accepted; use a queue + message-id dedupe past a few thousand.
  const fresh = messages.filter((m) => !done.has(dedupeKey(m)));
  const sent: string[] = [];
  const failed: { recipient: string; error: string }[] = [];
  const todo: Message[] = [];
  for (const m of fresh) {
    if (isValidRecipient(m.to)) { todo.push(m); continue; }
    failed.push({ recipient: m.to, error: "Not a valid email address." });
    await log.add({ kind: m.kind, recipient: m.to, subject: cleanHeader(m.subject), status: "failed", error: "Not a valid email address.", actorId, userId: m.userId, collegeId: m.collegeId, batchKey }).catch(() => {});
  }
  for (let i = 0; i < todo.length; i += BATCH_SIZE) {
    await Promise.all(todo.slice(i, i + BATCH_SIZE).map(async (m) => {
      const subject = cleanHeader(m.subject);
      let error: string | undefined;
      try {
        await withTimeout(transport.sendMail({
          to: cleanHeader(m.to), subject, text: m.text, html: m.html,
          ...(m.attachment && { attachments: [{ filename: "student-credentials.xlsx", content: m.attachment }] }),
        }));
        sent.push(m.to);
      } catch (e) {
        const code = (e as { code?: unknown })?.code;
        error = `${typeof code === "string" ? code + ": " : ""}${e instanceof Error ? e.message : "Send failed"}`.replace(/[\r\n]+/g, " ").slice(0, 300);
        failed.push({ recipient: m.to, error });
      }
      try {
        await log.add({ kind: m.kind, recipient: m.to, subject, status: error ? "failed" : "sent", error, actorId, userId: m.userId, collegeId: m.collegeId, batchKey });
      } catch (e) {
        console.error(`[mail] could not write EmailLog: ${(e as Error).message}`);
      }
    }));
  }
  return { sent, failed, skipped: messages.length - fresh.length };
}
