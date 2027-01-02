import { CONSOLE_ROLES } from "@/lib/access";
import { apiUser } from "@/lib/auth";
import { notFound } from "@/lib/offers/http";
import { viewerWith } from "@/lib/people/access";
import { photoFor } from "@/lib/people/photo";
import { picture } from "@/lib/people/photo-response";

/** A person's photo, for whoever may see that person. photoFor decides. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const u = await apiUser(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE");
  const bytes = u && (await photoFor(await viewerWith(u, "EMPLOYEES", "SEE"), params.id));
  return bytes ? picture(bytes) : notFound();
}
