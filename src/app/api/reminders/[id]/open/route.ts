import { CONSOLE_ROLES } from "@/lib/access";
import { openFor } from "@/lib/agent/list";
import { apiUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** On to WhatsApp, with the words as they are now and the number only here (agent-chases DESIGN section 7). With nothing left to send, back to the list. */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  const u = await apiUser(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE");
  if (!u) return new Response(null, { status: 401 });
  const to = await openFor(u, params.id), home = u.role === "EMPLOYEE" || u.role === "CANDIDATE" ? "/my/to-send" : "/console/to-send";
  const list = new URL(req.url).searchParams.get("from") === "agent" ? "/console/agent" : home;
  return new Response(null, { status: 303, headers: { location: to && typeof to === "object" ? to.url : `${list}?said=${to === "unread" ? "unread" : "gone"}`, "cache-control": "no-store", "referrer-policy": "no-referrer" } });
}
