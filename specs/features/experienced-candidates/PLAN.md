# PLAN: release 34

Order: the records and their lock, then the rules without screens, then the screens, then the file, then the checks. Each step starts with a test that fails. Nothing is released before the whole is done.

New code in `src/lib/candidates/` (`facts`, `prospects`, `already`, `list`, `import`) and `src/app/console/candidates/` (`new`, `upload`, `waiting/[id]`). Changed: the Candidates page, `addByHand`, Add someone, an applicant's page, the clean-up. No new package.
