/** Question text; ```fenced``` parts render as code (DSA questions). Plain text otherwise, as before. */
export default function Stem({ text, className }: { text: string; className?: string }) {
  const parts = text.split(/```[a-zA-Z]*\n?/);
  return (
    <div className={className}>
      {parts.map((p, i) =>
        i % 2 ? (
          <pre key={i} className="my-3 overflow-x-auto rounded-xl bg-ink-900 p-4 font-mono text-[13px] leading-relaxed text-ink-50">{p.replace(/\n$/, "")}</pre>
        ) : (
          p && <p key={i} className="whitespace-pre-wrap">{p.trim()}</p>
        ),
      )}
    </div>
  );
}
