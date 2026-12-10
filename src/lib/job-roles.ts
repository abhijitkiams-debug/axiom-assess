/** hiring-drives Part 1: job roles a student opted for, and HR's resume link. Pure, so the upload and actions share it. */
export type KnownRole = { id: string; name: string; active: boolean };

const SEP = /[;,]/;

/** A sheet cell like "SDE; Data Analyst" -> role ids. Only active roles match, case-insensitively. Empty -> no ids. */
export function parseRoleCell(cell: string, known: KnownRole[]): { ids: string[] } | { error: string } {
  const active = known.filter((r) => r.active);
  const ids: string[] = [];
  for (const part of cell.split(SEP).map((s) => s.trim()).filter(Boolean)) {
    const r = active.find((x) => x.name.toLowerCase() === part.toLowerCase());
    if (!r) return { error: `Unknown role '${part}'. Roles: ${active.map((x) => x.name).sort((a, b) => a.localeCompare(b)).join(", ") || "none yet"}.` };
    if (!ids.includes(r.id)) ids.push(r.id);
  }
  return { ids };
}

const LINK_ERROR = "Resume link must start with http:// or https:// (max 500 characters).";

export function parseResumeUrl(s: string): { url: string | null } | { error: string } {
  const v = s.trim();
  if (!v) return { url: null };
  if (v.length > 500) return { error: LINK_ERROR };
  try {
    const u = new URL(v);
    return u.protocol === "http:" || u.protocol === "https:" ? { url: v } : { error: LINK_ERROR };
  } catch {
    return { error: LINK_ERROR };
  }
}

export function roleNameError(name: string): string | null {
  const v = name.trim();
  if (v.length < 2 || v.length > 60) return "Role name must be 2-60 characters.";
  if (SEP.test(v)) return "Role name can't contain ; or ,";
  return null;
}
