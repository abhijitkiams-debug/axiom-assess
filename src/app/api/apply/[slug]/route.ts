import { leaveProfile } from "@/lib/candidates/site";
import { respond } from "../respond";

/** Public: someone leaves their profile, for no job in particular (apply-page FR-5). */
export const POST = (req: Request, { params }: { params: { slug: string } }) => respond(req, (r) => leaveProfile(params.slug, r));
