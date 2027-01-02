import { NextResponse } from "next/server";
import { apiAccess } from "@/lib/auth";
import { tick } from "@/lib/modules";
import { sightOf } from "@/lib/sight";
import { tokenCounterKey } from "@/lib/students";
import { prisma } from "@/lib/db";
import { EXPIRED, liveCredentials, openCredentials } from "@/lib/credentials";
import { writeSheet } from "@/lib/sheets";

const MAX_BODY = 3_000_000; // ~5000 students sealed is well under this
const MAX_DOWNLOADS = 5; // per token; counted in the audit log so it holds across instances

const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { "cache-control": "no-store" } });

/** POST only, token in the JSON body: it must never appear in a URL, access log or Referer. Never log the payload. */
export async function POST(req: Request) {
  const u = await apiAccess("CANDIDATES", "MANAGE", "SUPER_ADMIN", "HR", "COLLEGE_ADMIN");
  if (!u || !tick(u, "DOWNLOADS")) return fail("Not found", 404);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return fail("Request too large.", 413);
  const text = await req.text().catch(() => "");
  if (text.length > MAX_BODY) return fail("Request too large.", 413);
  let body: { token?: unknown } | null = null;
  try { body = JSON.parse(text); } catch { /* handled below */ }
  if (typeof body?.token !== "string" || !body.token) return fail(EXPIRED, 410);

  const students = openCredentials(body.token, u.id);
  if (!students) return fail(EXPIRED, 410);

  // Keyed on the IV, not the token text: lenient base64url decoding lets the text change without changing the token.
  const key = tokenCounterKey(body.token);
  if (!key) return fail(EXPIRED, 410);
  // Record first, then count: concurrent requests each see their own row, so the cap cannot be raced.
  // Written directly (audit() swallows errors); if this fails the route fails closed with a 500.
  await prisma.auditLog.create({ data: { actorId: u.id, action: "download-credentials", entity: "credentials-token", entityId: key } });
  const used = await prisma.auditLog.count({ where: { action: "download-credentials", entity: "credentials-token", entityId: key } });
  if (used > MAX_DOWNLOADS) return fail("This download link has been used too many times. Upload again to get new credentials.", 429);

  const rows = await liveCredentials(students, sightOf(u));
  if (!rows.length) return fail("All of these students have already changed their password.", 410);

  const colleges = await prisma.college.findMany({ where: { id: { in: [...new Set(rows.map((s) => s.collegeId))] } }, select: { id: true, name: true } });
  const collegeName = new Map(colleges.map((c) => [c.id, c.name]));
  const xlsx = await writeSheet(["Name", "Organisation", "Roll number", "Login ID", "Email", "Temporary password"], rows.map((s) => [s.name, collegeName.get(s.collegeId) ?? "", s.rollNumber ?? "", s.loginId, s.email ?? "", s.password]));
  return new NextResponse(new Uint8Array(xlsx), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": 'attachment; filename="student-credentials.xlsx"',
      "cache-control": "no-store",
    },
  });
}
