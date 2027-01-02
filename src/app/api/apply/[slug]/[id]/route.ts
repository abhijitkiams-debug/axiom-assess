import { apply } from "@/lib/openings/apply";
import { respond } from "../../respond";

/** Public: someone applies for a job (openings, DESIGN section 4). */
export const POST = (req: Request, { params }: { params: { slug: string; id: string } }) => respond(req, (r) => apply(params.slug, params.id, r));
