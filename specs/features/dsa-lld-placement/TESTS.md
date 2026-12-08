# TESTS: dsa-lld-placement

Run 2026-12-07. `tsc`, `next lint`: clean. `npm test`: 283 pass, 0 fail. Stack: throwaway `copycheck`
(port 3210), fresh volume, seed added 3,000 generated DSA + LLD questions. Checked in headless Chrome as HR.

| AC | Result |
|---|---|
| AC-1 | 11 domain tiles; Medium DSA, Hard DSA, LLD show 1,018 each; the Medium DSA tile lists 1,018, none from other sections. Header: "active across 11 domains". PASS |
| AC-2 | Domain LLD + Test 2: 339. Domain Verbal Reasoning + Test 2: 0. PASS |
| AC-3 | Subject DSA + LLD: 3,054. PASS |
| AC-4 | Subjects page: DSA + LLD card "3,054 active questions · Medium DSA 1,018 · Hard DSA 1,018 · Low-Level Design 1,018"; Open → goes to /console/questions/dsa. PASS |
| AC-5 | DSA view Test 2 · LLD "Filter in Question Bank →" lands on ?cat=LLD&t=2 with 339; old ?dsa=2:LLD gives 339, ?dsa=all 3,054. PASS |
| AC-6 | Aptitude tiles 375 each as before; real subject (Aptitude) unchanged; no engine, schema or scoring code touched. Only console error: missing /favicon.ico (pre-existing). PASS |
