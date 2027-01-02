import { NextResponse } from "next/server";
import { apiAccess } from "@/lib/auth";
import { TEMPLATE as EXPERIENCED } from "@/lib/candidates/import";
import { writeSheet } from "@/lib/sheets";

const label = (c: string) => c.replace(/\b\w/g, (m) => m.toUpperCase());

const TEMPLATES = {
  "students.xlsx": {
    module: "CANDIDATES" as const,
    roles: ["SUPER_ADMIN", "HR", "COLLEGE_ADMIN"] as const,
    columns: ["name", "roll number", "email", "department", "batch", "roles", "resume link"],
    example: ["Asha Rao", "CSE101", "asha@college.edu", "CSE", "2026", "SDE; Data Analyst", ""],
  },
  "experienced.xlsx": { module: "OPENINGS" as const, roles: ["SUPER_ADMIN", "HR"] as const, ...EXPERIENCED },
  "questions.xlsx": {
    module: "QUESTIONS" as const,
    roles: ["SUPER_ADMIN", "HR"] as const,
    columns: ["question", "option a", "option b", "option c", "option d", "option e", "correct answer", "difficulty", "explanation"],
    example: ["What is 2 + 2?", "3", "4", "5", "6", "", "B", "", "Adding two and two gives four."],
  },
  "employees.xlsx": {
    module: "EMPLOYEES" as const,
    roles: ["SUPER_ADMIN", "HR"] as const,
    columns: ["employee number", "full name", "work email", "joining date", "last day", "legal entity", "location", "department", "designation", "grade", "employment type", "manager employee number"],
    example: ["E-0042", "Asha Rao", "asha@company.example", "2024-06-12", "", "Your Company Pvt Ltd", "Pune", "Risk", "Analyst", "G3", "Permanent", "E-0007"],
  },
};

export async function GET(_req: Request, { params }: { params: { kind: string } }) {
  const t = Object.hasOwn(TEMPLATES, params.kind) ? TEMPLATES[params.kind as keyof typeof TEMPLATES] : null;
  const u = t && (await apiAccess(t.module, "MANAGE", ...t.roles));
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
