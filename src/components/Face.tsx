import { cx } from "./ui";

/** Someone's photo, or their initials. Their name always stands beside it, so it says nothing by itself. */
export default function Face({ id, name, photo, large }: { id: string; name: string; photo: boolean; large?: boolean }) {
  const size = cx("shrink-0 rounded-full", large ? "h-24 w-24 text-2xl" : "h-9 w-9 text-xs"), words = name.split(/\s+/).filter(Boolean);
  // eslint-disable-next-line @next/next/no-img-element -- behind a sign-in and never stored, so nothing to optimise
  if (photo) return <img src={`/api/photos/${id}`} alt="" width={large ? 96 : 36} height={large ? 96 : 36} loading="lazy" className={cx(size, "bg-ink-100 object-cover")} />;
  return <span aria-hidden className={cx(size, "grid place-items-center bg-ink-100 font-semibold uppercase text-ink-600")}>{[words[0], words.length > 1 ? words.at(-1) : ""].map((w) => [...(w ?? "")][0] ?? "").join("")}</span>;
}
