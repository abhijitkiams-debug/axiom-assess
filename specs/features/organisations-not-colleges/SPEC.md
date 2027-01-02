# FEATURE SPECIFICATION

Status: Approved
<!-- Waits for the owner's approval. From the owner's words of 2027-01-02, about a label on Users: "College (for College Admins) - College are also org so rename it". -->

## 1. Feature Name
"Organisation" instead of "College".

## 2. Problem
Axiom tests people from companies, schools and training centres, not from colleges only. The screens still say College everywhere.

## 3. User Story
As HR, I want one word that fits every kind of place candidates come from.

## 4. Scope
**In:** the words people read: the menu, pages, forms, messages, emails and the column headings of downloads.
**Out:** the code, the database, page addresses and links already sent (`?college=`). They keep their names, so nothing sent out breaks. No migration.

## 5. Requirements
- **FR-1** College becomes Organisation, Colleges becomes Organisations, College Admin becomes Organisation Admin, on every screen, message and email. Not one label alone: a menu that says Colleges beside a field that says Organisation would be worse than today.
- **FR-2** On Users the field reads "Organisation (for Organisation Admins)".
- **FR-3** Downloads say Organisation in the column heading.
- **FR-4** Left as they are: "Colleges" on the public front page, which speaks to colleges; "College" as a kind in the free pilot form, beside Company and School; example addresses such as `asha@college.edu`.

## 6. Business Rules
- **BR-1** Nobody gains or loses a right.
- **BR-2** Uploads need no change: no upload has a college column.

## 7. Edge Cases
- "Organisation chart" and "Organisation" in the employee's menu mean our own company. They stay. The list of places is "Organisations", under Tests.
- Lines already in the log keep the word they were written with.
- Somebody who reads our downloads with their own sheet has to look for the new heading.

## 8. Acceptance Criteria
- **AC-1** A test goes through every page, message and email and finds "college" only where FR-4 allows it.
- **AC-2** Old links to a test for one college still work.
- **AC-3** All existing tests pass; those that look for the old word look for the new one.

## 9. Order
Release 32, by itself, after release 31: about 40 files, words only.
