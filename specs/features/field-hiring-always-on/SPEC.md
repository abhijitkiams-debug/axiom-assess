# FEATURE SPECIFICATION

Status: Approved
<!-- Approved by the owner on 2027-01-02, to go with release 31. The release still needs the owner's OK. From the owner's words of 2027-01-02: "Why this need switch off and on. Isn't it part of Hiring module". -->

## 1. Feature Name
Field hiring is part of Hiring. No switch.

## 2. Problem
Mandates are hidden until a Company Admin switches field hiring on in Settings. The switch was put there so releases could go live unseen while they were being built. They are finished now, so it only stands in the way.

## 3. User Story
As HR, I want Mandates under Hiring from the start, without looking for a setting first.

## 4. Scope
**In:** the Field hiring card in Settings goes. Mandates and everything behind them are always there, for the same roles as today.
**Out:** the switch for consent and papers, and the agent's switches. They stay, and stay off: papers wait for the lawyer and the outside security review.

## 5. Requirements
- **FR-1** Mandates is in the Hiring menu for everyone whose role may open it. No page says field hiring is off.
- **FR-2** The two job roles (Field officer, Calling agent), their two interview rounds each, and the list of states are made the first time HR opens the mandate lists or a new mandate, not for a company that never does. A role that already has that name is used, as today.
- **FR-3** Recruiters can be added at once. They still see only the mandates given to them.
- **FR-4** A company that had switched it on notices nothing.

## 6. Business Rules
- **BR-1** Nobody gains a right. Each role may do what it may do today with the switch on.
- **BR-2** No paper, PAN or Aadhaar is asked for because of this.

## 7. Edge Cases
- Two people open it first at the same moment: the roles are made once.
- No mandates yet: the page says so and how to open the first one. The dashboard shows nothing for them.

## 8. Acceptance Criteria
- **AC-1** In a company that never touched the setting, HR opens a mandate with no step in Settings.
- **AC-2** Roles, rounds and states are made once, also when two start together.
- **AC-3** For each role, pages and actions answer as they do today with the switch on.
- **AC-4** Papers and every kind of the agent's messages are off afterwards, as before.
- **AC-5** All existing tests pass, apart from those that test the switch itself, which go with it.

## 9. Data
No migration. The saved setting is no longer read.

## 10. Risk
A company without field staff sees one more menu item. Accepted: simpler than a setting.

## 11. Order
In release 31, beside the employee timeline. Small: about a dozen places stop asking.
