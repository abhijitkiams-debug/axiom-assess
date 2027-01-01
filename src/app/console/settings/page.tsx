import Link from "next/link";
import { companyId, prisma } from "@/lib/db";
import { fieldOn } from "@/lib/field/reach";
import { agentSetup, answerers, candidateWords } from "@/lib/agent/setup";
import { showDay } from "@/lib/people/fields";
import { saveAgentWords, saveAnswerers } from "@/app/agent-actions";
import { switchFieldHiring } from "../mandate-actions";
import { requireRole } from "@/lib/auth";
import { aiEnabled } from "@/lib/ai";
import SendTestEmailButton from "@/components/SendTestEmailButton";
import AiProviderFields from "@/components/AiProviderFields";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { Badge, Card, Field, PageHeader, fmtDate } from "@/components/ui";
import { unnamed } from "@/lib/company";
import { getAiSettings, getBaseUrl, getEmailSettings } from "@/lib/settings";
import { redact } from "@/lib/secrets";
import { saveCompanyName, saveSettings, saveEmailSettings, saveAiSettings, saveHelp, saveLimits, saveRetention, purgeNow } from "../actions";
import { getHelp, KEEP_MONTHS } from "@/lib/desks/help-setup";
import { hidesAsker } from "@/lib/desks/questions";
import { homeLimits, LIMITS, MOST_DAYS, type LimitKey } from "@/lib/home/limits";
import { PLAN } from "@/lib/plan/rules";
import { RETENTION_DAYS } from "@/lib/retention";
import { getRetention, previewPurge } from "@/lib/retention-server";

export const dynamic = "force-dynamic";

export default async function Settings() {
  await requireRole("SUPER_ADMIN");
  const s = (await prisma.setting.findFirst({ where: { key: "platform" } }))?.value as { name?: string; supportEmail?: string; certificateSignatory?: string; baseUrl?: string } | undefined;
  const [agent, people, field, limits, help, smtp, ai, retention, base, company] = await Promise.all([agentSetup(), answerers(), fieldOn(), homeLimits(), getHelp(), getEmailSettings(), getAiSettings(), getRetention(), getBaseUrl(), prisma.company.findUniqueOrThrow({ where: { id: companyId() }, select: { name: true, slug: true } })]);
  const named = !unnamed(company);
  const due = retention.days ? await previewPurge(retention.days) : null;
  const logs = await prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 40 });
  const actors = new Map((await prisma.user.findMany({ where: { id: { in: logs.map((l) => l.actorId!).filter(Boolean) } }, select: { id: true, email: true } })).map((u) => [u.id, u.email]));
  return (
    <>
      <PageHeader kicker="Platform" title="Settings" />
      <div className="grid gap-6 xl:grid-cols-[400px_1fr]">
        <div className="space-y-6">
          <Card title="Company">
            <ActionForm action={saveCompanyName} className="space-y-3">
              <Field label="Name" hint="On your jobs page, for anyone to see."><input name="name" className="input" required maxLength={120} defaultValue={named ? company.name : ""} autoComplete="organization" /></Field>
              <Field label="Web address" hint={named ? <>Your jobs are at <span className="break-all">{base}/c/{company.slug}/jobs</span>. Links you’ve shared stop working if this changes.</> : "Small letters, digits and hyphens, such as your company’s name. It becomes part of every job’s address."}><input name="slug" className="input" required maxLength={40} defaultValue={named ? company.slug : ""} autoCapitalize="none" autoComplete="off" spellCheck={false} /></Field>
              <Submit>Save company</Submit>
            </ActionForm>
          </Card>
          <Card title="Branding & certificates">
            <ActionForm action={saveSettings} className="space-y-3">
              <div><label className="label">Platform name</label><input name="name" className="input" defaultValue={s?.name ?? "Axiom Assess"} /></div>
              <div><label className="label">Support email</label><input name="supportEmail" type="email" className="input" defaultValue={s?.supportEmail ?? ""} /></div>
              <div><label className="label">Certificate signatory</label><input name="certificateSignatory" className="input" defaultValue={s?.certificateSignatory ?? ""} /></div>
              <div><label className="label">Platform URL (used in emailed links)</label><input name="baseUrl" type="url" className="input" defaultValue={s?.baseUrl ?? "http://localhost:3100"} /></div>
              <Submit>Save settings</Submit>
            </ActionForm>
          </Card>
          <Card title="Email (SMTP)">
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
              <div><label className="label" htmlFor="smtp-pass">Password</label><input id="smtp-pass" name="password" type="password" autoComplete="new-password" className="input" placeholder={smtp?.password ? `saved ${redact(smtp.password)} (leave blank to keep)` : ""} />{smtp?.secretUnreadable && <p role="alert" className="mt-1 text-xs text-rose-700">Stored secret can&apos;t be decrypted (the key changed) — re-enter it.</p>}</div>
              <div><label className="label" htmlFor="smtp-fn">From name</label><input id="smtp-fn" name="fromName" className="input" defaultValue={smtp?.fromName ?? ""} /></div>
              <div><label className="label" htmlFor="smtp-fa">From address</label><input id="smtp-fa" name="fromAddress" type="email" required className="input" defaultValue={smtp?.fromAddress ?? ""} /></div>
              <Submit>Save email settings</Submit>
            </ActionForm>
            <SendTestEmailButton />
          </Card>
          <Card title="AI provider">
            <ActionForm action={saveAiSettings} className="space-y-3">
              <AiProviderFields provider={ai?.provider ?? "off"} model={ai?.model ?? ""} baseUrl={ai?.baseUrl ?? ""} />
              <div><label className="label" htmlFor="ai-key">API key</label><input id="ai-key" name="apiKey" type="password" autoComplete="new-password" className="input" placeholder={ai?.apiKey ? `saved ${redact(ai.apiKey)} (leave blank to keep)` : ""} />{ai?.secretUnreadable && <p role="alert" className="mt-1 text-xs text-rose-700">Stored secret can&apos;t be decrypted (the key changed) — re-enter it.</p>}</div>
              <Submit>Save AI settings</Submit>
            </ActionForm>
          </Card>
          <Card title="Proctoring data">
            <ActionForm action={saveRetention} className="space-y-3">
              <div>
                <label className="label" htmlFor="ret-days">Delete flags, snapshots and ID photos</label>
                <select id="ret-days" name="days" className="input" defaultValue={retention.days ?? "off"}>
                  <option value="off">Never (keep everything)</option>
                  {RETENTION_DAYS.map((d) => <option key={d} value={d}>{d} days after a test ends</option>)}
                </select>
              </div>
              <p className="text-xs text-ink-500">Runs once a day. Scores, ranks, certificates and integrity scores are kept.</p>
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
          <Card title="Help">
            <ActionForm action={saveHelp} className="space-y-3">
              <Field label="Who to contact about harassment" hint="Shown on everyone’s Help page, such as the name, phone and email of your committee. No desk ever gets these."><textarea name="contact" className="input min-h-24" maxLength={500} defaultValue={help.contact} /></Field>
              <Field label="Delete closed questions, with their files"><select name="months" className="input" defaultValue={help.months}>{KEEP_MONTHS.map((m) => <option key={m} value={m}>{m} months after they were closed</option>)}</select></Field>
              <Submit>Save help</Submit>
            </ActionForm>
          </Card>
          <Card title="Field hiring">
            <ActionForm action={switchFieldHiring}>
              <input type="hidden" name="on" value={field ? "no" : "yes"} />
              <p className="mb-4 text-sm text-ink-700">{field ? <>On. Recruiters see only the <Link href="/console/mandates" className="font-semibold text-brand-700 hover:underline">mandates</Link> given to them. Cancel the open ones before you switch it off.</> : "Off. Switch it on to open mandates by city and lender, and to give them to recruiters. It adds two job roles, each with two interview rounds."}</p>
              <Submit className={field ? "btn-outline" : "btn-primary"} confirm={field ? "Switch field hiring off? Recruiters see nothing until it is on again." : undefined}>{field ? "Switch off" : "Switch on"}</Submit>
            </ActionForm>
          </Card>
          <div id="agent" className="scroll-mt-6">
            <Card title="The agent">
              <p className="mb-4 text-sm text-ink-700">Each morning it writes to everyone who has something open, and a person sends each message. These two answer for it: what nobody does or sends comes to them. Switch it on under <Link href="/console/agent" className="font-semibold text-brand-700 hover:underline">Agent</Link>.</p>
              <ActionForm action={saveAnswerers} className="space-y-3">
                {([["accountable", "Who answers for it", agent.accountable], ["standIn", "Stand-in, while they are away", agent.standIn]] as const).map(([name, label, now]) => (
                  <Field key={name} label={label}><select name={name} className="input" required defaultValue={people.some((p) => p.id === now) ? now! : ""}><option value="">Choose</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
                ))}
                {people.length < 2 && <p className="text-sm text-ink-700">It takes two people who manage everyone’s records. Give a second person that access first.</p>}
                <Submit>Save people</Submit>
              </ActionForm>
              <ActionForm action={saveAgentWords} className="mt-5 border-t border-ink-100 pt-5">
                <input type="hidden" name="yes" value={agent.words ? "no" : "yes"} />
                <p className="text-sm text-ink-700">{agent.words ? <>Your lawyer’s yes is noted since {showDay(agent.words)}. Candidates agree to these words when they apply:</> : "Candidates are written to only once they agreed to these words. Show them to your lawyer first. From your yes on, they stand where candidates apply:"}</p>
                <p className="mb-4 mt-2 rounded-xl bg-ink-50 px-4 py-3 text-sm text-ink-800">{candidateWords(company.name)}</p>
                <Submit className="btn-outline" confirm={agent.words ? "Take it back? Candidates are not written to, and new ones aren’t asked." : `Did your lawyer agree to these words?\n\n${candidateWords(company.name)}`}>{agent.words ? "Take it back" : "My lawyer agreed to these words"}</Submit>
              </ActionForm>
            </Card>
          </div>
          <Card title="When the dashboard says late">
            <ActionForm action={saveLimits} className="space-y-3">
              <p className="text-sm text-ink-500">Working days each thing may wait. Weekends and holidays of the place it belongs to don’t count.</p>
              <div className="grid grid-cols-2 items-end gap-3">
                {(Object.keys(LIMITS) as LimitKey[]).map((k) => (
                  <Field key={k} label={LIMITS[k].label}><input name={k} type="number" inputMode="numeric" min={0} max={MOST_DAYS} step={1} required className="input" defaultValue={limits[k]} /></Field>
                ))}
              </div>
              <Submit>Save days</Submit>
            </ActionForm>
          </Card>
          <Card title="Integrations">
            <div className="flex items-center justify-between text-sm"><span>AI features (profiles, summaries, drafting)</span>{(await aiEnabled()) ? <Badge tone="green">connected</Badge> : <Badge tone="amber">not configured</Badge>}</div>
            <p className="mt-2 text-xs text-ink-500">Choose a provider and key in the AI provider card above. If nothing is saved there, the server&apos;s <code className="font-mono">ANTHROPIC_API_KEY</code> environment variable is used instead. With no provider at all, the app uses simple built-in rules.</p>
          </Card>
        </div>
        <Card title="Audit log (latest 40)" pad={false} className="min-w-0">
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Audit log">
          <table className="table">
            <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Entity</th></tr></thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap text-xs text-ink-500">{fmtDate(l.createdAt)}</td>
                  <td className="text-xs">{hidesAsker(l) ? "Someone, privately" : l.actorId === PLAN ? "The hiring plan" : (l.actorId && actors.get(l.actorId)) ?? "system"}</td>
                  <td><Badge>{l.action}</Badge></td>
                  <td className="text-xs text-ink-500">{l.entity} <span className="font-mono text-ink-400">{l.entityId?.slice(-8)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </Card>
      </div>
    </>
  );
}
