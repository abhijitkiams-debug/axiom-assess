import { Badge } from "@/components/ui";
import { EXIT_STATES, type ExitState as State } from "@/lib/exit/words";

const TONE = { ASKED: "amber", CONFIRMED: "brand", WITHDRAWN: "gray", CANCELLED: "gray" } as const;
export const ExitState = ({ state, passed }: { state: State; passed?: boolean }) => <Badge tone={passed ? "gray" : TONE[state]} className="font-sans leading-4 tracking-normal">{passed ? "Left" : EXIT_STATES[state]}</Badge>;
