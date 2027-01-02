# PLAN: Roles and users

Status: Approved by the owner, 2027-01-02
Design: [DESIGN.md](DESIGN.md). Tasks: [TASKS.md](TASKS.md). Release 33, by itself, after 31 and 32.

## Order, and why
1. **Write down what is true today.** The record of every answer to every role comes first, on unchanged code. Without it there is nothing to compare with.
2. **The tables, the list of modules and the check**, with no page using them. The record still matches.
3. **Reach**, gate by gate. `STAFF` still gets in nowhere.
4. **Open module by module**: hiring, tests, offers and joining, people. After each: the record matches, and the three levels are tried for that module.
5. **The screens** to make roles and people. Until now only tests can make a `STAFF` account.
6. **Review, rehearse, release.**

The app can be released after any step up to 5: nothing is visible and nobody's access differs.

## Rules for the build
- Test first. For each module: the three levels and the reach fail before the code is written.
- `isHiringAdmin(u)` inside `src/lib` is never widened to mean `STAFF`. Where `STAFF` may pass, the place asks for its module.
- A place that isn't clear stays shut, and goes on a list for the owner.
- No new package. No change to an existing table.
- The full run after each module, in its three parts at once.

## Review focus
What is most likely to go wrong, each with a test in the task that owns it:
1. A page opened by two modules, such as a candidate's: each part shows only with its own module.
2. Counts, search results and menu numbers that include what the reader can't open.
3. A download or file address that is right, for a person out of reach.
4. An action called with an id of a reached person and one of an unreached person together.
5. An organisation or opening taken away while the page is open.

## Release
Backup, rehearse on a copy of live, compare rows before and after, 32 to 33 and back, before and after a `STAFF` account exists. Then with the owner's OK.
