# Stage 4B-1V — DON!! / TCGCSV offline reconciliation

**Status: implemented as an offline-only source planner; not a database importer.**

- Repository: `andrew420t/the-grand-line-archive`
- Base audit branch: `audit/official-bandai-inventory-stage4b-1l-2026-11-27`
- Feature branch: `feature/don-tcgcsv-offline-importer-stage4b1v-2026-11-30`
- Base commit: `45ac5241bd6b44357dd02c8e7eb74994da562530`
- Pinned source: `hotavocado/koala-kollect-data@619965ec198047de519dc6eb098c7a56aed9bd58`
- Source tree: `d0059fd77462cf377b9dfd65d87a6afabc76077f`

## Scope

The planner reads only these five source files from the pinned archive:

- `data/don_sets.jsonl`
- `data/cards.jsonl`
- `data/card_observations/tcgcsv.jsonl`
- `data/printings/tcgcsv.jsonl`
- `data/printing_locators/tcgcsv.jsonl`

It validates stable DON design identities, one TCGCSV observation per design, printing-to-design identity, DON rarity/site, source set assignments, and a locator for every referenced printing. It retains source JSON records in the report.

Pinned acceptance counts:

| Evidence | Expected |
|---|---:|
| DON design rows | 165 |
| TCGCSV observations | 165 |
| Distinct referenced printing keys | 308 |
| Matching TCGCSV printings | 308 |
| Matching TCGCSV locators | 308 |

The verified source printing variants are 85 normal, 150 foil and 73 gold. The planner calculates variant totals from the source rows rather than assuming them.

## Provenance and identity safeguards

- A DON design identity is kept language-neutral.
- TCGCSV observation `lang` is preserved as source evidence; it is not silently converted into a Bandai English/Japanese card identity.
- TCGCSV printing identities remain separate from Bandai EN/JP printings.
- TCGPlayer image URLs are explicitly classified as third-party source images, never Bandai official URLs.
- Every DON set association is retained from `don_sets.jsonl`; no product relationship is inferred from a set slug.
- Missing, duplicate, mismatched or orphaned records block the plan.
- Full parsed source rows are retained in the output for auditability.

## Run

From a local checkout with the pinned source archive extracted:

```sh
node scripts/don-tcgcsv-offline-importer-stage4b1v.mjs \
  --dry-run \
  --source-dir /path/to/pinned/koala-kollect-data \
  --source-commit 619965ec198047de519dc6eb098c7a56aed9bd58 \
  --source-tree d0059fd77462cf377b9dfd65d87a6afabc76077f \
  --output artifacts/don-tcgcsv-offline-plan.json
```

The planner has no Supabase dependency, credential lookup, network access, SQL generation or live-write mode. `--dry-run` is mandatory. It does not create or apply a migration.

Tests are included in `tests/donTcgcsvOfflineImporter.test.js` and run through the existing `npm test` command.

## Explicit non-goals / blockers

This change does not define or migrate new database tables. It does not import DON records, change the existing ten catalogue tables, change legacy inventory, link products, or decide the final UI display model. A separate schema proposal and explicit Testing-only migration/import approval remain required.

No Supabase project was connected. No database reads or writes, migrations, Production access, deployment, merges, or changes to PR #37 / PR #38 were performed.


## CI verification — 30 November 2026

The pinned-source workflow completed successfully on the feature branch.

- Workflow: [Stage 4B-1V DON TCGCSV offline validation](https://github.com/andrew420t/the-grand-line-archive/actions/runs/46337243316)
- Run ID: `46337243316`
- Commit: `d9dfb5808ae15bfa622e8c5ca1b97be61a0c5349`
- Result: `success`
- Pinned source commit and tree identity: passed.
- Importer syntax check: passed.
- Focused DON tests: 8 passed, 0 failed.
- Full repository test suite: 405 passed, 0 failed.
- Lint: passed with 17 existing warnings, 0 errors.
- Application build: passed (Vite emitted its chunk-size advisory).
- Real pinned-source offline dry-run: `DON_TCGCSV_RECONCILED_DRY_RUN`, no validation errors.

The retained dry-run artifact reports 165 DON designs, 165 observations, 308 distinct referenced printing keys, 308 matched TCGCSV printings, 308 matched locators, and 308 source set assignments. Variant counts are normal 85, foil 150 and gold 73.

Artifact: [Download dry-run evidence](https://github.com/andrew420t/the-grand-line-archive/actions/runs/46337243316/artifacts/15340672045)

Artifact SHA-256: `ca798030ecb14183a62a9eaa8d9f208e170aababe5c41e12545d8f29052d7095`

The artifact explicitly records zero database connections, zero database writes, no SQL generation and no Production access. This is source reconciliation evidence only; it is not a database import or schema approval. PR #39 remains a draft and unmerged.