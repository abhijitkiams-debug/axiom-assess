# Review: Easy to use (release 37, the frame)

Three independent reviews of the finished code on 2027-01-02: security, the screens, and the match to the spec, each by reading. Each finding below was checked before it was fixed: by a test that failed first, or by doing it in the browser on the old build and again on the new one. The fixes were reviewed by nobody but the author.

## Security

No critical, high or medium finding.

| # | Level | Found | Done |
|---|---|---|---|
| 1 | Low | A reminder in the Inbox named the person, also when the list itself hides them: on leave today, or no longer the sender's to write to | The line says "A reminder". The list, which checks each, says to whom. `inbox` |
| 2 | Low | Search could be asked without end by a script | 120 a minute for each person, then refused. Browser: the 121st is |
| 3 | Low | The menu's entries carried addresses of settings the person isn't offered, and a recruiter's that of Lender packs. An address only; the pages stayed shut (found by the two-company test) | Left out. Unit `pages` |

Found sound: what search asks for each role and company; the sign-in, the origin and no keeping of answers; what the Inbox says of a private question and of leave; each settings page's own check; the two wider doors.

## The screens

| # | Level | Found | Done |
|---|---|---|---|
| 1 | Medium | The last answer of a kind took "Approved." away with the list | It stays. Browser |
| 2 | Medium | Enter pressed quickly in Search opened somebody found for the words before | Waits for the answer to these words; pages open at once. Browser |
| 3 | Medium | Attendance opened from My profile couldn't ask for the location. Older than this release | The page loads afresh from every link. Browser |
| 4 | Low | The last page of the Inbox stood empty once its only line was answered | Goes to the page before |
| 5 | Low | Why an answer was refused stood above a long list, out of sight | The page goes there |
| 6 | Low | A kind that couldn't be read also said that nothing waits | Says the first only |
| 7 | Low | Search said "Nothing found" when it couldn't search | Says that. Browser |

4, 5 and 6 were changed by reading the code and weren't provoked in a browser.

## Against the spec

| # | Level | Found | Done |
|---|---|---|---|
| 1 | High | The two lists of who opens what didn't have the new pages | Recorded from the running site and each difference read: HR and roles with something to set up now open Settings, as approved; the eight settings pages are the Company Admin's; the Inbox is everybody's own. Nothing else moved |
| 2 | Medium | Leaving could only be found by search | At the foot of My profile (FR-10) |
| 3 | Low | New, Drive opened the top of the list | Goes to the form |
| 4 | Low | Four sentences still said "My record" | My profile or My work |
| 5 | Low | Five icons nobody uses | Removed |

## To know

- The approvals list now carries the id of the office each person works at, to the browser of who answers them. It names no place and opens nothing.
- Offers for somebody you referred no longer count in your Inbox: you couldn't answer them there either.
- A resignation that waits for you as HR and as the manager is one line, not two.
- Inside a made-up company without leave policies, "apply leave" finds nothing: there is no such page yet.
