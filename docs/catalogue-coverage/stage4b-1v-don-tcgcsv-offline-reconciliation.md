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
