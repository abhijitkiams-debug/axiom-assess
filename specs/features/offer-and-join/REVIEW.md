# REVIEW: Offer and join

## Release 8 (2026-12-26)
Two independent reviews, code and security, each reading the whole change without the other's notes.

| # | Finding | Outcome |
|---|---|---|
| S1 high | A signature picture with a second header could use gigabytes and stop the server | Fixed: only its header and picture are used; smaller limit |
| S2 high | A temporary password given before approval opened the letter after it | Fixed: approval ends it; the history shows every reset ever |
| S3 medium | A small PDF could unpack past the worker's limit | Fixed: total memory watched, one at a time. That alone stopped it late (up to 1.5 GB), found by a failing test on 2026-12-27; the worker now ends at the first buffer over 64 MB (128 MB at most) |
| S4 medium | Without `SETTINGS_KEY`, letters were sealed with the sign-in secret | Fixed: nothing is saved |
| S5 low | 200 opens pushed resets off the history | Fixed: counted apart |
| S6 low | An approval during a long import or bulk reset was missed | Fixed: asked again before each batch |
| S7 low | The signed copy was rewritten, not added to | Fixed: starts with the letter byte for byte |
| S8 low | A very long word could hold the server for minutes | Fixed |
| C1 | After the clean-up closed an expired offer, extend did nothing and a new version crashed | Fixed: refused, with what to do |
| C2 | "Someone changed this offer" vanished, with what was typed | Fixed: both stay |
| C3 | The candidate's page isn't refreshed when an answer is refused | Kept: refreshing would put the new version under the same button, so a second press could accept terms nobody read. They are told to reload |
| C4 | HR without employee access saw no offer state (D6) | Fixed: state only, no link |
| C5 | Bulk resets dropped people with an offer without a word | Fixed: counted, without saying why |
| C6 | A tap stored an empty signature | Fixed |
| Small | Switched-off person could be offered; hidden error on switching off; links to cleared files; signed copy lost on withdrawal; withdrawn offers counted; wrong label on Copy | Fixed |
| Tests | One race tested one way only; one assertion checked nothing; clean-up then change untested | Fixed |

**Rulings**
- BR-1 is about the version. If B changes an offer A prepared, A may approve B's version: two people have still seen it. If wrong: carry `editorIds` over, one line.
- The menu count asks who the viewer is on every console page. Kept: a few milliseconds.
- The same three-line text escape for searches exists three times. Kept, not worth touching the employee code now.

**Open, not from this work:** the Rounds table on a drive makes that page wider than a phone.
