# TESTS: dsa-lld-25

Run 2026-12-09 on the local throwaway stack (`-p copycheck`), commit 1345f49 plus the load-test setup fix.

| AC | How | Result |
|---|---|---|
| AC-001 | API start for a fresh candidate on a 20 + 5 test | 25 items: 20 MEDIUM_DSA then 5 LLD, no HARD_DSA. PASS |
| AC-002 | tests/unit/dsa.test.ts; API run answering 20 right, 5 wrong | Unit: 100 / 80 / 4 per answer. Live: Medium DSA 80/80, LLD 0/20, total 80. PASS |
| AC-003 | Browser: Create assessment, pick DSA + LLD | Duration switches to 30; field "DSA questions" 20, "LLD questions: 5 · 25 questions · 4 points each · 100 points"; 18 shows LLD 7. PASS |
| AC-004 | Browser: candidate in test room; deadline moved into the past; reload | Test room: "Q1 of 25 · Medium DSA · 4 points each", palette 20 + 5; after expiry status AUTO_SUBMITTED, "Your answers are in". PASS |
| AC-005 | Seed at startup on the local copy | "1 assessment(s) switched to 25 questions"; dsaCount defaults to 20. PASS |
| AC-006 | tests/unit/dsa-bank-gen.test.ts; `npm run bank:verify-dsa` | 1,000 MEDX questions, strings and graphs in every variant; Python ran 3,000 DSA snippets, 0 mismatches. Original 3,000 unchanged (same SHA-1). PASS |
| AC-007 | Assessment page blueprint; stored subjectScores | "Medium DSA 18 questions · 72 points, Low-Level Design 7 · 28". Results/CSV still list a Hard DSA column, empty on new papers. PASS (note) |
| AC-008 | tsc, lint, `node --test`, `next build` | All pass. PASS |

Note: LLD questions carry bank difficulty 2 and medium DSA 3 (labels from dsa-lld-bank); all are the bank's medium tier.
