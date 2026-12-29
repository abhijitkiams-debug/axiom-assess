# REVIEW: Run the day

## Release 16: company policies and letters (2026-12-29)
Three independent reviews: code and security on the finished work, then a second code review of the fixes. No critical finding, and no way found to read, accept or release what belongs to another person or company by swapping an id. The fixes to the second code review (13 to 17) were reviewed by nobody but the author.

Proof: **failed first** = its test was seen to fail before the fix. **Read** = no test shows it.

| # | Finding | Outcome | Proof |
|---|---|---|---|
| 1 | HR lost sight of who had accepted once a policy was retired, got a new version, or the person moved or left | Fixed: *Every acceptance*, on the page and in the download | Failed first |
| 2 | The list named today's version beside the date an earlier one was accepted | Fixed: it names the version accepted | Failed first |
| 3 | Changing a group, or a policy's group, gave everyone in it new days | Fixed: groups, policies and departments keep what held before; only people a change brings in get new days | Failed first |
| 4 | A department that moved made its people late at once, and HR for some places could move it | Fixed the same way; once a policy goes by departments, only someone who looks after everyone can move one | Failed first |
| 5 | A letter on request could be released to someone who had left (also found by the security review) | Fixed | Failed first |
| 6 | Search in a PDF covered only its first 20,000 characters | Fixed: 500,000. When no text could be read, the page says so | Failed first |
| 7 | A version overtaken before it started, or a read-only one in between, made people accept again although HR had said no | Fixed | Failed first |
| 8 | With a policy open while a new PDF came out, the button stayed open for a file nobody had opened | Fixed | Read |
| 9 | A letter made on the employee's record replaced the one made for a request, which then waited for good | Fixed: refused, and it says where to release the other | Failed first |
| 10 | "Who is it for" accepted letters that can't be printed; HR found out later | Fixed: said while asking | Failed first |
| 11 | "Reaches" counts the publisher, the list leaves them out | The page says so | Read |
| 12 | Signed copies shared the limit of 40 uploads in ten minutes with offers | Fixed: 200, counted apart | Read |
| 13 | Deleting a group a policy once had gave its people new days | Fixed: such a group stays | Failed first |
| 14 | Answering one request could remove the letter made for another of the same person | Fixed: refused | Failed first |
| 15 | Someone who came after a small new version got the days of the version before it | Fixed: the days of the version that was out when they came | Failed first |
| 16 | HR for some places was offered to record a paper copy for a direct report elsewhere, which was then refused | Fixed: not offered | Failed first |
| 17 | Of two versions that both start later, the list could name one that will never count | Fixed | Failed first |

**Rulings**
- A manager's team page shows at most 50 people with something to accept, those who are late first; before that it was 1.3 MB for a manager with 1,000 people.
- The company policies are not in the full people export. They have their own download.
- Changes to a group within one day count as one.

**Left as they are**
- A policy can be renamed after people have accepted it. The text can't change, and the log keeps both names (security review, low).
- That a PDF was opened before accepting is checked in the browser only, as designed. The acceptance itself is checked on the server.
- What the list costs with several thousand people: TECH_DEBT 18.
- About 20 people a second can accept on a machine like this one; past that everyone waits, and a few are asked to press again (TESTS). Axiom sends no email about a new policy, so nothing makes 1,000 people press in the same minute.

## Release 17: assets (2026-12-29)
Two independent reviews of the finished work: code and security. No critical or high finding. The fixes were reviewed by nobody but the author.

| # | Finding | Outcome |
|---|---|---|
| 1 | Someone on a desk could settle an item they had themselves, such as mark it returned (security, medium) | Fixed: refused, for HR and Company Admin too |
| 2 | A last day entered late hid an item given after it from the exit | Fixed: an exit covers all until they join again |
| 3 | The list of exits didn't count desks that still wait for items | Fixed |
| 4 | The items sheet gave the day of the last entry as "Since", not the day it was given | Fixed |
| 5 | A lost item stood both under what the person has and under what they had before | Fixed |
| 6 | An unused parameter | Removed |
| 7 | An outsider could learn from the answer whether an employee number exists (security, low) | Fixed: the item is checked first |

Found by the author after the reviews, both fixed: a column headed only "Employee" wasn't recognised in a file; on one's own item "Lost" was the bright main button.

**Left as they are:** the three accepted points in docs/SECURITY_REVIEW.md. The lead of a desk has no extra power yet; that comes with the helpdesk.
