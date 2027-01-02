import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "./ui";

/** One page of Settings: its name, the way back to its group, and what it is for. */
export default function SettingsPage({ group, title, about, children }: { group: string; title: string; about?: ReactNode; children: ReactNode }) {
  return (
    <>
      <PageHeader kicker={<Link href={`/console/settings#${group}`} className="hover:underline">Settings</Link>} title={title} subtitle={about} />
      <div className="max-w-2xl space-y-6">{children}</div>
    </>
  );
}
