import { ActionButton, ActionForm, Submit } from "@/components/forms";
import SettingsPage from "@/components/SettingsPage";
import { Card, fmtDate } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { RETENTION_DAYS } from "@/lib/retention";
import { getRetention, previewPurge } from "@/lib/retention-server";
import { purgeNow, saveRetention } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Proctoring data" };

export default async function Proctoring() {
  await requireRole("SUPER_ADMIN");
  const retention = await getRetention(), due = retention.days ? await previewPurge(retention.days) : null;
  return (
    <SettingsPage group="tests" title="Proctoring data">
      <Card>
        <ActionForm action={saveRetention} className="space-y-3">
          <div>
            <label className="label" htmlFor="ret-days">Delete flags, snapshots and ID photos</label>
            <select id="ret-days" name="days" className="input" defaultValue={retention.days ?? "off"}>
              <option value="off">Never (keep everything)</option>
              {RETENTION_DAYS.map((d) => <option key={d} value={d}>{d} days after a test ends</option>)}
            </select>
          </div>
          <p className="text-sm text-ink-500">Runs once a day. Scores, ranks, certificates and integrity scores are kept.</p>
          <Submit>Save retention</Submit>
        </ActionForm>
        {due && (
          <div className="mt-4 border-t border-ink-100 pt-4 text-sm">
            {due.tests === 0 ? (
              <p className="text-ink-500">Nothing is due for deletion now.{retention.lastRun && ` Last run ${fmtDate(new Date(retention.lastRun))}.`}</p>
            ) : (
              <>
                <p className="text-ink-700">Due now: {due.tests} test{due.tests === 1 ? "" : "s"}, {due.flags} flag{due.flags === 1 ? "" : "s"}{due.unreviewed > 0 && <span className="text-amber-700"> ({due.unreviewed} not reviewed yet)</span>}, about {Math.max(1, Math.round(due.bytes / 1_048_576))} MB.</p>
                <ActionButton action={purgeNow} className="btn-danger btn-sm mt-3" confirm={`Delete proctoring data from ${due.tests} test${due.tests === 1 ? "" : "s"} now? This can't be undone.`}>Delete now</ActionButton>
              </>
            )}
          </div>
        )}
      </Card>
    </SettingsPage>
  );
}
