# Fixture provenance

- `deposit/` and `credit/` are copied from the open-source project
  [monopoly](https://github.com/benjamin-awd/monopoly) (Benjamin Awd,
  AGPL-3.0-only, commit `fb93af9`), under its synthetic test data for the
  DBS debit (deposit) and credit card layouts. They contain invented names,
  account numbers and amounts only — no real personal data.
- `consolidated/page_01.txt` is synthetic, written for statement-sg in the
  layout of an official DBS/POSB consolidated statement (same headings and
  column spacing as the specimen), with invented names and numbers.

The official POSB specimen statement used by the reviewer's acceptance test
is NOT copied here; it stays under `scratch/acceptance/posb/`.