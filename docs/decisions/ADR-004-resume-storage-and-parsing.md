# ADR-004: Store resumes in Postgres; parse PDF with `unpdf`, DOCX with `jszip`

- Status: Accepted (user chose database storage and approved adding the dependency, 2026-12-03)
- Date: 2026-12-03

## Context
Candidates upload one PDF or DOCX resume of up to 5 MB. It must be private and survive container rebuilds. When AI is on, its text is sent to the configured provider to suggest profile fields. The providers include OpenAI-compatible and self-hosted models, which can't all read PDFs natively, so the server must extract the text itself.

## Options Considered
Storage:
1. **Postgres `bytea` in a separate `ResumeFile` table**:
   - already on the `pgdata` volume and backed up with the database;
   - one access path; no new Docker volume or file permissions.
   - Cost: the database grows (typically 100–300 KB per resume).
2. **Files on a new Docker volume**: a smaller database, but a second thing to back up, path-traversal and permission handling, and orphaned files when rows are deleted.
3. **Object storage (S3 or compatible)**: the right answer at scale, but a new service and new credentials for a local deployment.

PDF text:
1. **`unpdf`** (MIT, UnJS): a serverless build of Mozilla's pdf.js, pure JS with no native code, maintained.
2. **`pdf-parse`**: old, effectively unmaintained, bundles an outdated pdf.js, and has a known quirk where it reads a test file when imported in debug mode.
3. **Send the PDF to the model as a document**: no parser, but only some providers support it, which breaks the multi-provider rule (ADR-002).

DOCX text: **`jszip`** is already installed (exceljs depends on it). DOCX is a zip, so the text comes from `word/document.xml` by keeping `<w:t>` text and turning paragraph ends into newlines. We'd make `jszip` a direct dependency at the version already in the lockfile, so no new code is downloaded.

## Decision
Storage option 1, `unpdf` for PDF, `jszip` for DOCX. Text is capped at 20,000 characters and parsing is time-limited. Image-only PDFs give no text, and the upload succeeds without suggestions.

## Consequences
- One new runtime dependency (`unpdf`), approved by the user. It still needs a dependency review entry (licence, maintenance, advisories) when it's added.
- Moving to object storage later only touches `ResumeFile` and the two resume routes.
- No OCR: scanned resumes get no suggestions (SPEC §8 allows this).
