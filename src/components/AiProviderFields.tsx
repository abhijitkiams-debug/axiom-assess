"use client";
import { useState, useTransition } from "react";
import { PROVIDER_DEFAULTS, type Provider } from "@/lib/ai-provider";
import { testAiConnection } from "@/app/console/actions";

/** Provider/model/base URL fields: picking a provider pre-fills defaults unless the admin typed their own. */
export default function AiProviderFields({ provider: p0, model: m0, baseUrl: u0 }: { provider: Provider; model: string; baseUrl: string }) {
  const [provider, setProvider] = useState(p0);
  const [model, setModel] = useState(m0);
  const [baseUrl, setBaseUrl] = useState(u0);
  const [res, setRes] = useState<{ ok: true } | { ok: false; error: string } | null>(null);
  const [pending, start] = useTransition();
  const pick = (next: Provider) => {
    const prev = PROVIDER_DEFAULTS[provider], d = PROVIDER_DEFAULTS[next];
    if (!model || model === prev.model) setModel(d.model);
    if (!baseUrl || baseUrl === prev.baseUrl) setBaseUrl(d.baseUrl);
    setProvider(next);
    setRes(null);
  };
  return (
    <>
      <div><label className="label" htmlFor="ai-prov">Provider</label>
        <select id="ai-prov" name="provider" className="input" value={provider} onChange={(e) => pick(e.target.value as Provider)}>
          {(Object.keys(PROVIDER_DEFAULTS) as Provider[]).map((p) => <option key={p} value={p}>{p}</option>)}
        </select></div>
      <div><label className="label" htmlFor="ai-model">Model</label><input id="ai-model" name="model" className="input" value={model} onChange={(e) => setModel(e.target.value)} /></div>
      <div><label className="label" htmlFor="ai-url">Base URL (required for self-hosted)</label><input id="ai-url" name="baseUrl" type="url" className="input" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} /></div>
      <div className="flex items-center gap-3">
        <button type="button" className="btn-outline" disabled={pending} onClick={() => start(async () => setRes(await testAiConnection()))}>{pending ? "Testing…" : "Test connection"}</button>
        <span className="text-xs text-ink-500">Tests the saved settings.</span>
      </div>
      {res && (res.ok
        ? <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Connection works.</p>
        : <p role="alert" className="break-words rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{res.error}</p>)}
    </>
  );
}
