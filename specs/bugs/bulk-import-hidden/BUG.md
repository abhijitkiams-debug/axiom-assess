# BUG: Bulk import is hidden below the student list

Status: Fixed (2026-12-10)

## What happens
On Console → Candidates, the "Bulk import" card sits in a right-hand column only on screens 1280px and wider
(`xl:grid-cols-[1fr_360px]`). Narrower, the grid is one column and the card comes after the whole student table
and pager, so HR must scroll past every student to reach it.

## Expected
Bulk import is visible without scrolling past the list, at every screen width.

## Cause
`src/app/console/candidates/page.tsx`: the import card is the second grid child; below `xl` it stacks under the table.

## Fix
Below `xl`, show the card first (`order-first xl:order-none`). Wide screens are unchanged (right column, top).

## Regression check
Layout only, no logic: checked in the browser at 800px and 1440px wide (no unit test applies).
