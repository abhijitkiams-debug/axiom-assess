import AiProviderFields from "@/components/AiProviderFields";
import { ActionForm, Submit } from "@/components/forms";
import SettingsPage from "@/components/SettingsPage";
import { Badge, Card } from "@/components/ui";
import { aiEnabled } from "@/lib/ai";
import { requireRole } from "@/lib/auth";
import { redact } from "@/lib/secrets";
import { getAiSettings } from "@/lib/settings";
import { saveAiSettings } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "AI provider" };

export default async function Ai() {
  await requireRole("SUPER_ADMIN");
  const [ai, on] = await Promise.all([getAiSettings(), aiEnabled()]);
  return (
    <SettingsPage group="tests" title="AI provider" about={<>For profiles, summaries and drafting. If nothing is saved here, the server’s <code className="font-mono">ANTHROPIC_API_KEY</code> is used. With no provider at all, Axiom uses simple built-in rules.</>}>
      <Card title="Provider" action={on ? <Badge tone="green">Connected</Badge> : <Badge tone="amber">Not set up</Badge>}>
        <ActionForm action={saveAiSettings} className="space-y-3">
          <AiProviderFields provider={ai?.provider ?? "off"} model={ai?.model ?? ""} baseUrl={ai?.baseUrl ?? ""} />
          <div><label className="label" htmlFor="ai-key">API key</label><input id="ai-key" name="apiKey" type="password" autoComplete="new-password" className="input" placeholder={ai?.apiKey ? `saved ${redact(ai.apiKey)} (leave blank to keep)` : ""} />{ai?.secretUnreadable && <p role="alert" className="mt-1 text-xs text-rose-700">Stored secret can&apos;t be decrypted (the key changed). Enter it again.</p>}</div>
          <Submit>Save AI settings</Submit>
        </ActionForm>
      </Card>
    </SettingsPage>
  );
}
