import { CATEGORY_LABEL, type Category } from "@/lib/bank/types";
import { iqBand } from "@/lib/engine/scoring";
import { Logo } from "./Logo";

export interface CertData {
  name: string;
  college: string;
  title: string;
  iq: number | null; // null on subject-only tests
  percentile: number;
  subjects: { name: string; percent: number; passed: boolean | null }[];
  date: Date;
  code: string;
  signatory: string;
  platform: string;
  top: string[];
}

export default function Certificate({ d }: { d: CertData }) {
  return (
    <div className="relative mx-auto aspect-[1.414] w-full max-w-4xl overflow-hidden bg-white p-[5%] shadow-lift print:shadow-none">
      <div className="pointer-events-none absolute inset-3 border border-ink-200" />
      <div className="pointer-events-none absolute inset-5 border-2 border-ink-900" />
      <div className="absolute -right-20 -top-20 h-64 w-64 rounded-full bg-brand-100" />
      <div className="relative flex h-full flex-col">
        <div className="flex items-center justify-between"><Logo /><span className="font-mono text-xs text-ink-400">No. {d.code}</span></div>
        <div className="mt-[6%] text-center">
          <div className="kicker">Certificate of Assessment</div>
          <p className="mt-4 text-sm text-ink-500">This certifies that</p>
          <h1 className="mt-2 font-display text-5xl font-semibold tracking-tight text-ink-900">{d.name}</h1>
          <p className="mt-2 text-sm text-ink-500">{d.college}</p>
          <p className="mx-auto mt-6 max-w-xl text-[15px] leading-relaxed text-ink-700">
            completed the proctored <b>{d.title}</b>
            {d.iq !== null && <> and achieved an estimated IQ of <b>{d.iq}</b> ({iqBand(d.iq).label}), placing them at the <b>{Math.round(d.percentile)}th percentile</b> of the general population</>}
            {d.iq === null && " with the results below"}.
          </p>
          {d.subjects.length > 0 && (
            <p className="mt-3 text-sm text-ink-700">
              {d.subjects.map((s) => `${s.name} ${Math.round(s.percent)}%${s.passed === null ? "" : s.passed ? " (pass)" : " (not passed)"}`).join(" · ")}
            </p>
          )}
          {d.top.length > 0 && <p className="mt-3 text-sm text-ink-500">Strongest domains: {d.top.map((t) => CATEGORY_LABEL[t as Category]).join(" · ")}</p>}
        </div>
        <div className="mt-auto flex items-end justify-between">
          <div>
            <div className="w-48 border-t border-ink-900 pt-1 text-xs font-semibold">{d.signatory}</div>
            <div className="text-[11px] text-ink-500">{d.platform}</div>
          </div>
          <div className="text-right text-[11px] text-ink-500">
            Issued {d.date.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}<br />Verify at /verify/{d.code}
          </div>
        </div>
      </div>
    </div>
  );
}
