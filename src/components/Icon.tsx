import {
  BadgeCheck, Briefcase, CalendarClock, ChartColumn, CircleHelp, CircleUser, ClipboardList, Clock, DoorOpen, FileCheck, FileSignature, FileText, Flag, House, Inbox, Laptop,
  LifeBuoy, LogOut, Mail, Network, Palmtree, Radio, School, ScrollText, Settings, Trophy, UserSearch, Users, UsersRound, Wrench, type LucideIcon,
} from "lucide-react";
import type { IconName } from "@/lib/icons";

const DRAWN: Record<IconName, LucideIcon> = {
  home: House, inbox: Inbox, interview: CalendarClock, opening: Briefcase, mandate: ClipboardList, drive: School, candidate: UserSearch, offer: FileSignature, test: FileCheck, question: CircleHelp, live: Radio, flag: Flag,
  result: Trophy, chart: ChartColumn, joining: DoorOpen, people: Users, tree: Network, policy: ScrollText, letter: Mail, asset: Laptop, attendance: Clock, leave: Palmtree, probation: BadgeCheck, exit: LogOut, settings: Settings,
  profile: CircleUser, document: FileText, help: LifeBuoy, team: UsersRound, desk: Wrench,
};

/** Its name always stands beside it, so it says nothing by itself. */
export default function Icon({ name, className = "h-5 w-5 shrink-0" }: { name: IconName; className?: string }) {
  const Drawn = DRAWN[name];
  return <Drawn aria-hidden className={className} strokeWidth={1.75} />;
}
