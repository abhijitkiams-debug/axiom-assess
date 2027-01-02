import Timeline from "@/components/Timeline";
import { Card } from "@/components/ui";
import { showDay, type Day } from "@/lib/people/fields";
import { storyOf } from "@/lib/people/story";

/** Somebody's own timeline, for them. */
export default async function MyTimeline({ id, today, joinsOn }: { id: string; today: Day; joinsOn: Day }) {
  const entries = await storyOf(id, today, "own");
  return <Card title="Timeline">{entries.length ? <Timeline entries={entries} /> : <p className="text-sm text-ink-500">Your time here starts on {showDay(joinsOn)}.</p>}</Card>;
}
