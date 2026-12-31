# REVIEW: The hiring plan

## Release 21: the plan at work (not live yet)
Two independent reviews of the finished work: code and security. No critical finding, four high. The fixes were reviewed by nobody but the author.

Proof: **failed first** = its test was seen to fail without the fix. **Read** = no test shows it.

| # | Finding | Outcome | Proof |
|---|---|---|---|
| 1 | High, security: HR could make a link and say "yes, keep my details" as the person | Fixed: a link HR made asks nothing; the person can still answer signed in, and take a yes back through any link | Failed first |
| 2 | High, security: a stranger who applies with someone's email gets an account with a password of their own choosing; HR later puts the real person into it | Fixed as far as it can be without email: HR is told nobody checked the email, the person gets a new password from HR, whoever was signed in is signed out, and earlier links set none any more. **Proving an email needs email, which is on hold** | Failed first |
| 3 | High, security: an interviewer who referred the applicant could move them on alone with a Hire | Fixed: such a scorecard waits for HR | Failed first |
| 4 | High: in a job on the plan, an interview round that HR decides was on no line of the dashboard; nor was such a test | Fixed: "an interview to decide", "a finished test to decide" | Failed first |
| 5 | A later application with the same email could set the password of the account an earlier one made | Fixed | Failed first |
| 6 | Taking the yes back left the resume in a job where HR had turned them down, and failed once HR changed the first reason | Fixed: both go; only where there is an offer their details stay, and the page says so | Failed first |
| 7 | With a second company: an email that has an account there failed every minute, and 200 of those would stop everyone | Fixed: that one is paused and left to HR | Failed first |
| 8 | HR couldn't clear "a result changed" once the next round had begun | Fixed: HR may confirm what the plan decided; anything else stays locked | Test written after |
| 9 | A draft offer of the plan was on no line of the dashboard | Fixed: "a draft offer to finish", until HR has saved it | Failed first |
| 10 | "Done" also when some people were left out of keeping | Fixed: says how many | Read |
| 11 | In a campus drive, clearing a "no" let the plan move the person on | Fixed: refused while the plan runs | Failed first |
| 12 | A filled job still listed its selected people one by one | Fixed | Failed first |
| 13 | A job that closes by itself after a year kept the plan's untouched drafts, and so those people's details for good | Fixed: the drafts go with it | Failed first |
| 14 | An offer that was waiting could be approved after the last place was filled | Fixed: refused, as for a new offer | Failed first |
| 15 | The interview's picture outlived the resume when an offer that came to nothing was kept | Fixed | Failed first |
| 16 | "HR decided" where the plan had; "They move on by themselves" while the whole job is paused | Fixed | Read |
| 17 | Found by the sign-in test while fixing 2: that new password would have opened the offer letter of someone with an offer in another job | Fixed: refused; whoever manages that offer gives the password | Failed first |

**Left as they are**
- The address of whoever signs in is read from a header Railway sets (security, low, suspected). Older than this change and decided then.
- Moving 200 people into one job takes about 5 seconds, once, in the background.

## Release 22: interviews that arrange themselves (live 2026-12-31, f094cc3)
Two independent reviews of the finished work: code and security. One critical finding, two high. The fixes were reviewed by nobody but the author.

| # | Finding | Outcome | Proof |
|---|---|---|---|
| 1 | Critical: an interviewer or candidate who never answers was not noticed where the interviewer takes interviews every day. The time came before "one working day without an answer" was over, a new time started the wait afresh, and after three such times HR read "no interview time suited them" | Fixed: how long each has been silent is kept apart from the time proposed. The next interviewer is asked after one working day, HR is told after two | Failed first |
| 2 | High, security: someone who applied with another person's email held a link that could see and answer that person's interview, once HR had put the real account in | Fixed: the link answers only for an account made for that very application, by a candidate who is still active. Everyone else answers signed in | Failed first |
| 3 | High: with the job or person paused, whoever had been told "HR will arrange a time" was on no list of HR's | Fixed: they are listed, paused or not | Failed first |
| 4 | A candidate could ask for any minute, cut up an interviewer's hours and feel their way through their calendar | Fixed: only the times there are, and 60 tries a minute | Failed first; the limit: read |
| 5 | A booking that failed at Google threw the held time and its answers away | Fixed: it is put back as it was; if someone else got the time, the plan proposes another | Failed first |
| 6 | A referral noted after a time was held didn't stop the interview | Fixed: neither yes books it, and someone else is asked | Failed first |
| 7 | A yes on an old page could go to a different interviewer at the same time | Fixed: an answer names when it was asked | Failed first |
| 8 | "Fewest interviews that week" didn't count those already done | Fixed | Failed first |
| 9 | "Nobody is free", where the only one named hadn't answered | Fixed: says so | Failed first |
| 10 | A list of times closed while loading came back | Fixed | Read |

**Left as they are**
- HR can't simply cancel a held time. They set another one, decide, or pause the person. A button for it is a new wish, not in the spec.
- While a job is paused, a candidate whose time ran out reads "We're looking for a time". It goes on when HR lets the plan go on.
