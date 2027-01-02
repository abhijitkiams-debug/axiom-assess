import Frame from "@/components/frame/Frame";
import { frameFor } from "@/lib/frame";
import { requireEmployee } from "@/lib/people/guard";

export const metadata = { title: "My profile" };

export default async function MyLayout({ children }: { children: React.ReactNode }) {
  return <Frame f={await frameFor((await requireEmployee()).user, "my")} role="">{children}</Frame>;
}
