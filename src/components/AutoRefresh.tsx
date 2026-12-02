"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export default function AutoRefresh({ seconds = 10 }: { seconds?: number }) {
  const router = useRouter();
  const [on, setOn] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => {
      router.refresh();
      setTick((x) => x + 1);
    }, seconds * 1000);
    return () => clearInterval(t);
  }, [on, seconds, router]);
  return (
    <button type="button" onClick={() => setOn(!on)} className="btn-outline btn-sm" title={`Refreshed ${tick} times`}>
      <span className={`h-2 w-2 rounded-full ${on ? "animate-pulse bg-mint-500" : "bg-ink-300"}`} />
      {on ? `Live · every ${seconds}s` : "Paused"}
    </button>
  );
}
