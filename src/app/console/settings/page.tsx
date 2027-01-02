import { notFound } from "next/navigation";
import SettingsList from "@/components/SettingsList";
import { PageHeader } from "@/components/ui";
import { CONSOLE_ROLES } from "@/lib/access";
import { requireRole } from "@/lib/auth";
import { openerFor } from "@/lib/frame";
import { settingsFor } from "@/lib/pages";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings" };

/** Whatever this person may change, in groups (easy-to-use FR-12, FR-14). Every page asks for itself who may open it. */
export default async function Settings() {
  const groups = settingsFor(await openerFor(await requireRole(...CONSOLE_ROLES, "STAFF")));
  if (!groups.length) notFound();
  return (
    <>
      <PageHeader title="Settings" />
      <SettingsList groups={groups} />
    </>
  );
}
