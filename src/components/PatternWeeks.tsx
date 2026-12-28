"use client";
import { useState } from "react";
import { Field } from "@/components/ui";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** The weeks of a work pattern: 2 halves is a whole working day, 0 is off. saveWorkPattern reads `weeks` and `day n`. */
export default function PatternWeeks({ days }: { days: number[] }) {
  const [weeks, setWeeks] = useState(days.length / 7);
  return (
    <div className="space-y-4">
      <Field label="It repeats every"><select name="weeks" className="input" value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n === 1 ? "week" : `${n} weeks`}</option>)}</select></Field>
      {Array.from({ length: weeks }, (_, w) => (
        <fieldset key={w}>
          <legend className="label">{weeks === 1 ? "Each week" : `Week ${w + 1}`}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {DAYS.map((d, i) => (
              <label key={d} className="block text-xs text-ink-500">{d}
                <select name={`day ${w * 7 + i}`} className="input mt-1" defaultValue={days[w * 7 + i] ?? days[i]}><option value="2">Works</option><option value="1">Half day</option><option value="0">Off</option></select>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
