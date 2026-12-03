#!/bin/bash
# Spec gate (AGENTS.md section 11): blocks Claude's edits to code until an
# approved spec exists. Reads the PreToolUse JSON on stdin; exit 2 blocks the
# edit and shows stderr to Claude. Docs, specs, memory, tests and config stay
# editable. shortcut: edits made through Bash (sed, echo >) aren't checked.
root="${CLAUDE_PROJECT_DIR:-$PWD}"
file=$(python3 -c 'import json,sys
t=json.load(sys.stdin).get("tool_input",{})
print(t.get("file_path") or t.get("notebook_path") or "")')
[ -z "$file" ] && exit 0
case "$file" in /*) ;; *) file="$root/$file" ;; esac
rel="${file#"$root"/}"
[ "$rel" = "$file" ] && exit 0                     # outside this project
case "$rel" in
  docs/*|specs/*|memory/*|.claude/*|tests/*|test/*|__tests__/*|.github/*) exit 0 ;;
  *.md|.env.example|.gitignore|*/__tests__/*|*.test.*|*.spec.*|test_*.py|*_test.py|*_test.go) exit 0 ;;
esac
grep -qsE '^Status: Approved' "$root"/specs/features/*/SPEC.md "$root"/specs/bugs/*/BUG.md && exit 0
cat >&2 <<MSG
Spec gate: no approved spec, so code edits are blocked ($rel).
Spec-driven development is mandatory (AGENTS.md section 11).
Next: ask the user the questions needed to write
specs/features/<feature>/SPEC.md (or specs/bugs/<bug>/BUG.md) from the
template, present it, and add "Status: Approved" only after they approve.
MSG
exit 2
