/** A policy as it was written: an empty line starts a paragraph, "# " a heading. The same rules as a letter. */
export default function PolicyText({ body }: { body: string }) {
  return (
    <div className="max-w-prose space-y-4 break-words text-base leading-relaxed text-ink-800">
      {body.split(/\n\s*\n/).filter((p) => p.trim()).map((p, i) => (p.startsWith("# ")
        ? <h2 key={i} className="pt-2 font-display text-xl font-semibold text-ink-900">{p.slice(2).trim()}</h2>
        : <p key={i} className="whitespace-pre-line">{p.trim()}</p>))}
    </div>
  );
}
