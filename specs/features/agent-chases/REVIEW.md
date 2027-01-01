# Review: the agent chases (release 30)

Two independent reviews of the finished code on 2027-01-01, one for security and one for correctness, each by reading. Nothing critical. What they found, and what became of it:

| # | Found | Done |
|---|---|---|
| 1 | The lawyer's yes taken back, a candidate who had agreed before was still written to about interview times (both reviews) | Fixed: without the yes no candidate is written to. `agent-list` "the lawyer's yes taken back" |
| 2 | A number given for "my manager" opened for anyone who had to send the message: the next manager up, or who answers for the agent (both reviews) | Fixed: for their own manager alone. Everyone else picks the person in WhatsApp. `agent-list` "the number they gave their manager" |
| 3 | What others didn't send used up the accountable person's own 20 | Fixed. `agent-run` "doesn't take the accountable person's own room" |
| 4 | A message written before a day of leave could be sent on it, and counted as late | Fixed: it rests, without saying why, and its two days begin again. `agent-list`, `agent-run` |
| 5 | Something that couldn't be read just now, or came in while the page was open, counted as asked | Fixed: only what stood in the message counts. `agent-list` "only what the sender was shown" |
| 6 | After Stop the list still said that more wait for room | Fixed. `agent-list` "stopped, nothing more waits" |
| 7 | The focus was lost after No and Back, and after the last unsent message on the Agent page | Fixed; seen in the browser |
| 8 | No loading page for To send and Agent in the console | Fixed |
| 9 | With the clipboard blocked, "Did you send it?" never came | Fixed: it comes once the text was copied by hand |
| 10 | With "No reminders" on, a number given before couldn't be seen or removed | Fixed |
| 11 | With the agent off, people still saw the Reminders card | Fixed: it shows once the agent is on, or to take back what was said before |
| 12 | The WhatsApp link goes away in its own click, which some browsers may not like | Made safe; tried in Chromium only |

Left as it is:
- Somebody who was the manager this morning, with the page still open, can say a message is wrong. It goes to the accountable person, who can ask again.
- Nothing beside "Agent" in the menu counts what wasn't sent. The page itself does.
- The log names the kinds, which are the rules, and has no column of its own for them (FR-E4).
- DESIGN's "Leave it" on the Agent page isn't there: it would do nothing.

The fixes were reviewed by nobody but the author.
