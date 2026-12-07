# REVIEW: dsa-lld

Self-review against SPEC, 2026-12-07. No separate reviewer agent run yet.

- Authorization: variant is set only on the server (login hook, start, HR action). Named-candidate add/remove require hiring roles; remove is refused once the candidate has an attempt.
- Integrity: the answer key is frozen on the paper (`k`); DSA questions never appear in candidate review; answers to questions outside the paper are refused.
- Concurrency: advisory lock + `ON CONFLICT DO NOTHING` on `CandidateVariant.userId`; verified with 30 simultaneous logins.
- Aptitude path unchanged: DSA branches are keyed on `kind === "DSA_LLD"`; existing tests green.
- Questions: answers to all Python snippets were executed; complexity and LLD answers were checked by reasoning only. Two LLD items use patterns beyond the six listed (State; a timestamp queue). Human review of LLD answers recommended.
- Known limits: `dsa_variant_seq` is created on first use (`db push` does not manage sequences); a restore of the DB without the sequence restarts the round robin at Test 1, which only affects the spread, never existing assignments.
