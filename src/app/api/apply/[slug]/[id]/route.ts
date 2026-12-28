import { NextResponse } from "next/server";
import { apply } from "@/lib/openings/apply";

/** The one public upload: someone applies for a job (openings, DESIGN section 4). The middleware leaves it out, so its check of the sender is here too. */
export async function POST(req: Request, { params }: { params: { slug: string; id: string } }) {
  const origin = req.headers.get("origin");
  if (origin && (!URL.canParse(origin) || new URL(origin).host !== req.headers.get("host"))) return NextResponse.json({ error: "Cross-origin request blocked" }, { status: 403 });
  const r = await apply(params.slug, params.id, req);
  return NextResponse.json("link" in r ? r : { error: r.error }, { status: "link" in r ? 200 : r.status, headers: { "cache-control": "no-store" } });
}
