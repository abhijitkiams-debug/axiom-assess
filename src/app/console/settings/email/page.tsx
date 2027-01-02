import { ActionForm, Submit } from "@/components/forms";
import SendTestEmailButton from "@/components/SendTestEmailButton";
import SettingsPage from "@/components/SettingsPage";
import { Card } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { redact } from "@/lib/secrets";
import { getEmailSettings } from "@/lib/settings";
import { saveEmailSettings } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Email" };

export default async function Email() {
  await requireRole("SUPER_ADMIN");
  const smtp = await getEmailSettings();
  return (
    <SettingsPage group="connections" title="Email" about="The server Axiom sends from (SMTP).">
      <Card>
        <ActionForm action={saveEmailSettings} className="space-y-3">
          <div><label className="label" htmlFor="smtp-host">Host</label><input id="smtp-host" name="host" required className="input" defaultValue={smtp?.host ?? ""} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label" htmlFor="smtp-port">Port</label><input id="smtp-port" name="port" type="number" min={1} max={65535} required className="input" defaultValue={smtp?.port ?? 587} /></div>
            <div><label className="label" htmlFor="smtp-sec">Security</label>
              <select id="smtp-sec" name="security" className="input" defaultValue={smtp?.security ?? "starttls"}>
                <option value="starttls">STARTTLS</option><option value="tls">TLS</option><option value="none">None</option>
              </select></div>
          </div>
          <div><label className="label" htmlFor="smtp-user">Username</label><input id="smtp-user" name="user" autoComplete="off" className="input" defaultValue={smtp?.user ?? ""} /></div>
          <div><label className="label" htmlFor="smtp-pass">Password</label><input id="smtp-pass" name="password" type="password" autoComplete="new-password" className="input" placeholder={smtp?.password ? `saved ${redact(smtp.password)} (leave blank to keep)` : ""} />{smtp?.secretUnreadable && <p role="alert" className="mt-1 text-xs text-rose-700">Stored secret can&apos;t be decrypted (the key changed). Enter it again.</p>}</div>
          <div><label className="label" htmlFor="smtp-fn">From name</label><input id="smtp-fn" name="fromName" className="input" defaultValue={smtp?.fromName ?? ""} /></div>
          <div><label className="label" htmlFor="smtp-fa">From address</label><input id="smtp-fa" name="fromAddress" type="email" required className="input" defaultValue={smtp?.fromAddress ?? ""} /></div>
          <Submit>Save email settings</Submit>
        </ActionForm>
        <SendTestEmailButton />
      </Card>
    </SettingsPage>
  );
}
