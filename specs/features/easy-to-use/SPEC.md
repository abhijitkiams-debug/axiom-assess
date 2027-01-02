# SPEC: Easy to use

Status: Approved
<!-- From the owner's words of 2027-01-02: "Now lets study the UI of all top HRMS portal and compare with Axiom. Axiom seems to be a very basic portal interms of UX and user experience. Works on that to make it user friendly and keeping ease of acess as teh goal" and "Agent feature to be within setting options". The study is in RESEARCH.md. Approved by the owner on 2027-01-02: "Approve, build it later". -->

## 1. Problem
Axiom can do a great deal and makes people look for it. Daily work, setup and rare tools stand side by side. There is no search. An employee opens it to a table of facts, not to what they came for.

## 2. Goal
**Anything you do daily is one press from home. Anything else, you find by typing its name.**

## 3. Scope
**In:** the menu, search, inbox, both homes, Settings with the Agent inside, lists, icons, and the phone.
**Out:** what any feature does, who may do what, sign-in pages, the test room, public pages (release 35), the employee's profile (36), dark mode, other languages, arranging one's own home, email and WhatsApp.

## 4. Requirements

**The frame, on every page**
- **FR-1 Search** at the top, also with Ctrl or Cmd and K. Finds employees, candidates, jobs, drives, pages and things to do ("apply leave"). By name, number or email. Only what the person may open.
- **FR-2 New**, a button beside it: employee, candidate, job, drive, offer, letter. Only what they may make; not shown if that is nothing.
- **FR-3 The menu** keeps the sections the owner chose: Hiring, Tests, Onboarding, People, Time and payroll, Training and performance, Exit. Above them Home and Inbox; at the foot, Settings. Setup pages leave it. Drawn icons with their names beside them.
- **FR-4 The name or photo** at the top right opens: my profile, password, calendar, sign out. Somebody with both sides switches between "My work" and "HR" there.

**Inbox**
- **FR-5** Everything that waits for you in one list: leave, attendance, offers, exits, letters, interviews, probation views, tasks, policies, messages to send. Longest waiting first, late ones marked, by kind if wanted.
- **FR-6** What needs only yes or no is answered there. The rest opens its page. One count, on Inbox.

**HR's home**
- **FR-7** In this order: what needs you (the first five), today (who is away, who joins, interviews, last days), then numbers. Filters move to the numbers they belong to.
- **FR-8** No chart without figures. A new company sees its first steps instead: add a location, bring in employees, set leave.

**The employee's home**
- **FR-9** Today and the attendance button; leave left and Apply; what needs them; the next holiday; who in their team is away; the newest letter or policy.
- **FR-10** Their menu: Home, Inbox, My profile, Time and leave, Documents, People, Help; My team for managers; My desk for who works one. Refer someone stands on home. **Leaving** moves to the end of My profile, findable by search.
- **FR-11 On a phone** a bar at the bottom: Home, Inbox, Time, People, More. HR's: Home, Inbox, People, Hiring, More.

**Settings**
- **FR-12** One Settings with its own search, in groups: Company, People, Hiring, Time and leave, Joining and exit, Letters, Tests, **Agent**, Users and roles, Connections, Log. Each opens its own page. Today's setup pages come here and keep their addresses.
- **FR-13 The Agent is in Settings** and leaves the menu: on and off, what it chases, its people, its words, what it did. What it wrote for somebody to send is daily work and stands in the Inbox.
- **FR-14** Everybody sees only the settings they may change. Whoever answers for the Agent, and their stand-in, find it there, also if it is the only one.

**Lists**
- **FR-15** Search first, then the list. Filters work as they are chosen, stand as chips and stay in the address. Bulk tools appear once somebody is ticked; deleting is in a menu and asks. Import and download are in "More".
- **FR-16** A face or initials beside each person. Empty columns aren't shown. On a phone, a list is cards.

**Everywhere**
- **FR-17** One main button a page. A page says where it is and how to get back. Empty pages say what to do first. Saved and failed are said where one pressed.

## 5. Rules
- **BR-1** Nobody can open more or less than today. Menu, search, New, Inbox and Settings ask the same rules as the pages.
- **BR-2** Every address of today works.
- **BR-3** Nothing is taken away. What moved is found by search under its old name too.
- **BR-4** Search never finds PAN, Aadhaar, salary, private details or harassment cases.
- **BR-5** Axiom's own colours and type stay. No look of another product is copied.

## 6. Edge cases
A role with one page. An employee who is also HR. An interviewer or recruiter without a record. Two people with one name. Nothing found. 200 things waiting. Something answered by somebody else meanwhile. A slow connection. Attendance or leave not set up. An agency's employee. Very long names.

## 7. Acceptance
- **AC-1** From home, in two presses or fewer on a computer and a phone: approve leave, apply for leave, mark attendance, open an employee, add a candidate, open a job.
- **AC-2** Every page a role can open today is reached from the menu, Settings or search. Shown by a test for every role.
- **AC-3** Search shows nothing the person can't open, and nothing of another company.
- **AC-4** The Agent isn't in the menu; its page is in Settings for the Company Admin, whoever answers for it and their stand-in, and nobody else.
- **AC-5** The Inbox holds what the dashboard and every count hold today, no more and no less.
- **AC-6** Search answers within half a second with 1,000 employees and 10,000 candidates on this Mac. Home is no slower than today.
- **AC-7** 1280 and 375 px, by keyboard and with a screen reader's names; no sideways scroll.
- **AC-8** All existing tests pass; those that describe the old menu are changed with this spec as their reason.
- **AC-9** Three people who don't know Axiom, one of them from HR, do the six things of AC-1 without help.

## 8. In two releases
- **First: the frame.** Search, New, menu, icons, Inbox, Settings with the Agent, the phone bar.
- **Second: the pages.** Both homes, lists, empty pages.

**Later, as the owner decided on 2027-01-02.** I had proposed building it before releases 34, 35 and 36. Their screens are now built in the frame of today and move into the new one with this. The design and plan were written on 2027-01-02, as releases 37 and 38.

## 9. For the owner
When to build it. And who the three people of AC-9 are.
