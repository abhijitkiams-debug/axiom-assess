import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { writeSheet } from "@/lib/sheets";

const label = (c: string) => c.replace(/\b\w/g, (m) => m.toUpperCase());

const TEMPLATES = {
  "students.xlsx": {
    roles: ["SUPER_ADMIN", "HR", "COLLEGE_ADMIN"] as const,
    columns: ["name", "roll number", "email", "department", "batch", "roles", "resume link"],
    example: ["Asha Rao", "CSE101", "asha@college.edu", "CSE", "2026", "SDE; Data Analyst", ""],
  },
  "questions.xlsx": {
    roles: ["SUPER_ADMIN", "HR"] as const,
    columns: ["question", "option a", "option b", "option c", "option d", "option e", "correct answer", "difficulty", "explanation"],
    example: ["What is 2 + 2?", "3", "4", "5", "6", "", "B", "", "Adding two and two gives four."],
  },
};

export async function GET(_req: Request, { params }: { params: { kind: string } }) {
  const t = Object.hasOwn(TEMPLATES, params.kind) ? TEMPLATES[params.kind as keyof typeof TEMPLATES] : null;
  const u = t && (await apiUser(...t.roles));
  if (!t || !u) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await writeSheet(t.columns.map(label), [t.example]);
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${params.kind}"`,
      "cache-control": "no-store",
    },
  });
}
