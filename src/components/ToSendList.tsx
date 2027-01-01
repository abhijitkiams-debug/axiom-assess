import { toSend, type Sender } from "@/lib/agent/list";
import ToSend from "./ToSend";
import { Empty, PageHeader } from "./ui";

/** What somebody has to send today: the same under /my and in the console (agent-chases FR-B1). */
export default async function ToSendList({ u, said }: { u: Sender; said?: string }) {
  const { cards, gone, unread, behind } = await toSend(u), n = cards.length, minutes = Math.ceil(n / 3);
  return (
    <>
      <PageHeader title="To send" subtitle={n > 0 ? `${n} ${n === 1 ? "message" : "messages"}, about ${minutes} ${minutes === 1 ? "minute" : "minutes"}. Axiom wrote them; you send each one from your own WhatsApp.` : undefined} />
      <ToSendNotes said={said} gone={gone} unread={unread} />
      <ToSend cards={cards} />
      {!n && !unread && <Empty title="Nothing to send" body="New ones come at 9:00 on working days." />}
      {behind > 0 && <p className="mt-4 text-sm text-ink-500">{behind} more {behind === 1 ? "waits" : "wait"} for room here. They come on the next working day, once these are sent.</p>}
    </>
  );
}

/** Why a message isn't there any more, or isn't shown. `said`: from opening one. */
export const ToSendNotes = ({ said, gone, unread }: { said?: string; gone: number; unread: boolean }) => (
  <>
    {(gone > 0 || said === "gone") && <p role="status" className="mb-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{gone > 1 ? `${gone} messages are gone: what they asked for is done or has changed.` : "A message is gone: what it asked for is done or has changed."}</p>}
    {(unread || said === "unread") && <p role="alert" className="mb-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">Some things couldn’t be checked just now, so they aren’t shown. Try again in a moment.</p>}
  </>
);
