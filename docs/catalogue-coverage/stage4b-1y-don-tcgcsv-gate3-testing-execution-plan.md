# Stage 4B-1Y — Gate 3 Testing-Only Execution Plan

> **Status: GATE 3 PLAN — NOT APPROVED FOR EXECUTION**
>
> Gate 1: APPROVED — Option A, separate DON source-domain model.
>
> Gate 2: APPROVED — recommended defaults accepted.
>
> Gate 3: PREPARATION ONLY. This document does not authorise database access, SQL, migration creation/application, imports, deployment or application changes.

- Repository: `andrew420t/the-grand-line-archive`
- Feature branch: `feature/don-tcgcsv-offline-importer-stage4b1v-2026-11-30`
- PR #39: https://github.com/andrew420t/the-grand-line-archive/pull/39
- Gate 2 design: [Stage 4B-1X](stage4b-1x-don-tcgcsv-testing-implementation-design.md)
- Gate 1 architecture: [Stage 4B-1W](stage4b-1w-don-tcgcsv-lossless-data-model-proposal.md)
- Gate 2 design commit reviewed: `d558aad113c262d41ef7b59d1ad679e71b6979d9`
- Pinned upstream source: `hotavocado/koala-kollect-data@619965ec198047de519dc6eb098c7a56aed9bd58`
- Pinned tree: `d0059fd77462cf377b9dfd65d87a6afabc76077f`
- Manifest blob: `5b76b3f0ceb268d1bf43bff7c5dd54ab438076e7`
- Intended Testing project reference from prior review: `ehzqsnfkmwphyllhaqhe` (must be independently verified before any future connection; not verified live in this stage).

## 1. Approval history and present boundary

The user approved:
- Gate 1: Option A, separate language-neutral DON model; preserve TCGCSV provenance independently.
- Gate 2: detailed design using recommended defaults.

The user expressly instructed this stage to prepare Gate 3 only and not access Supabase, execute SQL, create migrations, import data or deploy.

Therefore, this document is an execution plan and approval request only. No connection, database inspection, SQL generation, migration file creation, data import, seed, application implementation or deployment is authorised now.

## 2. Gate 3 is split into two independent execution approvals

To prevent a migration approval being interpreted as import approval, Gate 3 is divided into:

### Gate 3A — Testing-only schema migration

A future explicit approval must authorise only:
- A read-only environment/project identity preflight.
- Required read-only inspection of the Testing project's current migration history and relevant schema/security state.
- Creation/review of the exact additive migration described below.
- Application of that migration to the independently verified Testing project only.
- Post-migration read-only verification and evidence capture.

Gate 3A does **not** authorise importing records, seeding data, changing application code, Production access or deployment.

### Gate 3B — Testing-only DON data import

This requires a second, separate explicit approval after Gate 3A succeeds and the migration has been verified.

A future Gate 3B approval must identify:
- Exact source commit, tree and manifest blob.
- Exact offline dry-run artifact SHA-256.
- Exact Testing project reference, independently verified again.
- Exact expected counts and variant distribution.
- Exact importer commit and file hashes.
- Exact run command and execution identity.
- Expected rows per table and reconciliation rules.

Gate 3B does not authorise Production access, deployment, inventory linking, product assignment or changes to existing Bandai records.

## 3. Target environment and fail-closed identity checks

Intended target: Testing Supabase project reference `ehzqsnfkmwphyllhaqhe`.

This is a previously documented intended Testing reference, not proof of the identity of any currently connected database.

Before any future Gate 3A or 3B operation:
1. Obtain the project reference from an independently trusted Supabase project dashboard or equivalent authoritative project metadata.
2. Compare it exactly with `ehzqsnfkmwphyllhaqhe`.
3. Confirm the environment's active Supabase URL and project metadata refer to the same project.
4. Confirm the execution environment has no Production credentials/configuration available to the task.
5. Fail closed if any value is missing, ambiguous, inconsistent or inaccessible.
6. Do not infer project identity from an environment variable alone.
7. Do not rely solely on the existing optional `app.settings.project_ref` migration guard; it can fail open when unset.
8. Record redacted evidence only. Never print or commit credentials, tokens, connection strings or service-role keys.

No project identity check has been performed in Stage 4B-1Y. No database has been contacted.

## 4. Gate 3A — exact proposed migration

### Proposed file

`supabase/migrations/20261201090000_catalogue_don_source_domain_stage4b1x.sql`

This is a proposed path only. The file has not been created. Before creation, the migration timestamp must be checked against the current repository migration sequence after Gate 3A approval; if a collision exists, stop and request a revised filename rather than overwriting anything.

### Additive objects

Create exactly these nine tables, subject to a fresh schema-collision check:

1. `catalogue_source_revisions`
2. `catalogue_source_files`
3. `catalogue_don_designs`
4. `catalogue_don_observations`
5. `catalogue_don_printings`
6. `catalogue_don_set_assignments`
7. `catalogue_don_locators`
8. `catalogue_don_image_evidence`
9. `catalogue_don_ingest_runs`

The full field, key, index, check and lifecycle specification is in Stage 4B-1X. The migration author must implement that specification without silently omitting fields or weakening constraints.

### Explicitly excluded objects and changes

- No changes to any existing Bandai catalogue table.
- No changes to existing EN/JP card, printing, observation or official-image constraints.
- No changes to `products`, `cards`, `sets`, `product_images`, `orders`, `order_items`, `profiles` or inventory links.
- No DON-to-product relationship table in the initial migration.
- No global-set mapping table in the initial migration.
- No inventory relationship or DON order workflow.
- No automatic mapping from DON set slugs to Bandai product or release-set identities.
- No client-side write grants.
- No public exposure of raw source JSON or importer diagnostics by default.
- No Production migration or deployment.

### Required migration properties

- Entire schema change should be atomic in one transaction if supported by the repository's migration runner.
- Every table has RLS enabled.
- Explicit grants and explicit policies are defined per table.
- All source evidence FKs use RESTRICT, not cascading deletion.
- Uniqueness uses source namespace plus immutable upstream identity keys.
- No DON design is assigned an EN/JP application language.
- TCGPlayer URLs are third-party evidence, never Bandai official image URLs.
- No direct browser INSERT/UPDATE/DELETE.
- Migration must be additive and safe when existing catalogue rows are present.
- A name collision, unexpected partial schema or unknown policy/grant state blocks application.

## 5. Gate 3A — preflight and execution sequence

Only after explicit Gate 3A approval:

| Order | Action | Access class | Required evidence | Stop condition |
|---:|---|---|---|---|
| 1 | Verify repository branch and commit | Git read | branch, SHA, clean/known diff | unexpected branch or changes |
| 2 | Verify migration filename/order | repository read | migration listing | collision or ordering ambiguity |
| 3 | Verify Testing project identity independently | external project metadata read | exact project ref match | mismatch or unavailable identity |
| 4 | Confirm no Production credentials/config in execution context | local environment metadata, redacted | pass/fail only | any Production target possible |
| 5 | Inspect Testing migration history | DB read | migration versions | unexpected/partial migration |
| 6 | Inspect relevant table names and schema | DB read | schema inventory | collisions or unexpected state |
| 7 | Inspect relevant grants, RLS, policies, constraints, triggers | DB read | security inventory | unexplained access or policy state |
| 8 | Capture/verify Testing backup or recoverable snapshot | Testing-only operation | backup ID/time and restore capability | no recoverable backup |
| 9 | Create exact migration file on isolated feature branch | repository write | diff and file hash | any out-of-scope file change |
| 10 | Run static migration review and tests | local/CI | logs | any failure |
| 11 | Apply migration to verified Testing only | DB write | migration run ID/version | any target ambiguity or error |
| 12 | Read back schema and security state | DB read | exact table/constraint/policy inventory | mismatch |
| 13 | Run schema integration/security tests | Testing-only | test report | any failed acceptance criterion |
| 14 | Publish evidence without secrets | repository write | report commit | sensitive data detected |

The order is mandatory. No step may be skipped to save time. If a preflight read reveals an issue, stop before migration.

## 6. Gate 3B — exact proposed importer and data scope

### Proposed future files

- `scripts/don-tcgcsv-testing-importer-stage4b1x.mjs`
- `scripts/lib/don-tcgcsv-persistence-mapper-stage4b1x.mjs`
- `tests/donTcgcsvPersistenceMapper.test.js`
- `tests/donTcgcsvTestingImporter.test.js`

The existing offline-only script `scripts/don-tcgcsv-offline-importer-stage4b1v.mjs` must remain offline-only. Do not add Supabase client code, secrets or database write capability to it.

### Approved source scope proposed for review

Pinned source:
- Commit `619965ec198047de519dc6eb098c7a56aed9bd58`
- Tree `d0059fd77462cf377b9dfd65d87a6afabc76077f`
- Manifest blob `5b76b3f0ceb268d1bf43bff7c5dd54ab438076e7`

Expected source populations from Stage 4B-1V:
- 165 DON designs.
- 165 TCGCSV observations.
- 308 distinct DON printing keys.
- 308 matching TCGCSV printings.
- 308 matching TCGCSV locators.
- Normal 85, foil 150, gold 73.

These are expected acceptance counts for this exact pin, not permission to alter the source or manufacture missing rows. If the verified dry-run artifact differs, stop and reconcile before Gate 3B execution.

### Mapping and write safeguards

- Preserve every raw source record and its source file/revision provenance.
- Preserve language-neutral design identity.
- Preserve TCGCSV observation language token as source evidence only.
- Preserve exact printing key, site, rarity and variant.
- Preserve every source set association and attribution type.
- Preserve exact locator identity and original URL provenance.
- Classify TCGPlayer URLs as third-party.
- Never create Bandai official image URLs from TCGPlayer URLs.
- Never infer product relationships from set slugs.
- Never create inventory links.
- Reject duplicate keys, missing references, orphan records, unknown variants and unexpected counts.
- Use unique source identities and idempotent upsert semantics only where the approved mapping explicitly allows them.
- Never delete database rows because a source row disappeared from a later feed.
- Record a run ID, source revision, counts and artifact digest.
- Read back persisted source keys and compare exactly with the approved dry-run manifest.

### Gate 3B execution sequence

Only after a separate Gate 3B approval:
1. Reconfirm Testing project identity independently.
2. Reconfirm approved migration version exists and matches its recorded checksum.
3. Re-run the exact pinned-source offline dry-run.
4. Verify its artifact SHA-256 matches the separately approved artifact.
5. Verify expected counts and variant distribution.
6. Generate the deterministic persistence plan.
7. Validate all references, uniqueness and target table row counts before connecting.
8. Open a connection only to the verified Testing project.
9. Apply the approved import transaction or approved idempotent batches.
10. Read back every imported source identity.
11. Compare counts, keys, set assignments, locators and image provenance.
12. Produce a reconciliation report.
13. Stop on any mismatch; do not automatically retry or delete rows.

## 7. Security and RLS acceptance matrix

The implementation must prove all of the following in Testing before acceptance:

| Actor | Published data read | Raw source evidence read | Write |
|---|---|---|---|
| anon | only if explicitly approved for a future public view; default deny at this stage | deny | deny |
| authenticated non-admin | no more than explicitly approved published view | deny | deny |
| trusted admin | read through reviewed admin path | reviewed access only | no direct browser table writes |
| isolated importer/service identity | minimum required for approved import | minimum required for approved import | only approved source-domain tables |

Additional checks:
- RLS enabled on all nine tables.
- No broad permissive policy.
- No inherited or accidental grants.
- No client write privileges.
- No service-role secret in client bundle, source file, workflow log or artifact.
- Existing Bandai RLS and policies remain unchanged.
- Existing inventory protections remain unchanged.

The exact admin identity mechanism must be verified from the live Testing project only after Gate 3A approval. If the project cannot establish a trusted admin mechanism, leave admin access disabled and request a design decision.

## 8. Test and acceptance matrix

### Before migration
- Static migration syntax and lint.
- Migration diff confirms only nine new tables and associated indexes/constraints/policies/grants.
- No existing table alteration.
- No forbidden schema object.
- Offline importer regression suite remains green.
- Existing full test suite, lint and build pass.

### After migration, before import
- Exactly nine expected tables exist.
- Every expected column, type, PK, FK, unique/check constraint and index exists.
- RLS enabled on all nine.
- Grants/policies match matrix.
- Existing Bandai schema, counts, policies and triggers unchanged.
- FK and uniqueness negative tests fail as expected.
- Anon/authenticated client write attempts are denied.
- Raw evidence is not public.
- No data imported: all nine new tables remain empty except any explicitly approved schema metadata, which should preferably remain empty too.

### After separately approved import
- 165 designs, 165 observations, 308 printings and 308 locators.
- Variant totals 85/150/73.
- All source set assignment rows accounted for from actual source.
- No duplicate or orphan identities.
- All raw source evidence and source revision links recoverable.
- Zero product relationships inferred.
- Zero DON records in Bandai EN/JP tables.
- Zero TCGPlayer images labelled Bandai official.
- Same source revision replay produces no duplicates or changed evidence.
- Read-back key-level reconciliation exactly matches the approved dry-run artifact.

## 9. Backup, rollback and recovery

Before Gate 3A migration:
- Create or verify a recoverable Testing backup/snapshot.
- Record snapshot ID, timestamp and restoration instructions.
- Confirm restoration can be performed without Production credentials.

Rollback:
- If migration fails transactionally, verify no partial objects remain.
- If migration succeeds but import has not started, disable any new access paths. Dropping empty tables is not automatic and requires explicit approval.
- After import, do not drop tables or delete rows as an automatic rollback.
- Prefer disabling new read/write paths and retaining immutable evidence.
- Any destructive rollback requires a new explicit approval and a fresh verified backup.
- Never run any rollback on Production.

Recovery testing must cover restoration, same-revision replay, interrupted batch resume and corrupted-row rejection in an isolated Testing context before the implementation is accepted.

## 10. Exact proposed change inventory after approval

| File/system | Planned change | Approval required |
|---|---|---|
| `supabase/migrations/20261201090000_catalogue_don_source_domain_stage4b1x.sql` | Add nine DON source-domain tables, constraints, indexes, RLS and grants | Gate 3A |
| `scripts/lib/don-tcgcsv-persistence-mapper-stage4b1x.mjs` | deterministic offline plan-to-row mapping | Gate 3B implementation |
| `scripts/don-tcgcsv-testing-importer-stage4b1x.mjs` | isolated Testing-only persistence runner | Gate 3B |
| `tests/donTcgcsvPersistenceMapper.test.js` | mapping and provenance regression tests | Gate 3B implementation |
| `tests/donTcgcsvTestingImporter.test.js` | idempotency, transaction and reconciliation tests | Gate 3B implementation |
| `docs/catalogue-coverage/stage4b-1x-...` | update design status/evidence after execution | relevant gate |
| `docs/catalogue-coverage/stage4b-1y-...` | append exact execution evidence | relevant gate |
| Existing Bandai catalogue tables/files | no changes | prohibited without separate scope |
| Production Supabase | no access or changes | permanently prohibited |

The migration filename must be checked for timestamp collision before use. No file in this inventory has been created as part of Gate 3 preparation.

## 11. Explicit exclusions and stop conditions

Stop immediately and report BLOCKED if:
- Testing project identity cannot be independently proven.
- Any Production credential or target could be selected by the runner.
- A migration/table/policy name collision exists.
- Existing Testing schema differs materially from the design.
- RLS/grants are broader than expected.
- A backup cannot be verified.
- The pinned source or artifact checksum differs.
- The dry-run counts or source identities differ.
- Any source row is unaccounted for.
- A proposed action would touch existing Bandai tables, inventory, orders or Production.
- A workflow is not the dedicated approved workflow or its commit is not the intended branch commit.

No automatic reruns after infrastructure failures. Preserve original run evidence and request approval before rerun, consistent with the Stage 4B-1V workflow rerun rules.

## 12. Gate 3 approval wording

No execution should begin until the user explicitly responds with the exact scope they approve.

### Gate 3A approval — schema migration only

Suggested approval wording:

> I approve Stage 4B-1Y Gate 3A only: you may perform the read-only Testing project identity and schema/security preflight, create and review the exact additive DON source-domain migration on the isolated feature branch, and apply that migration to the independently verified Testing Supabase project `ehzqsnfkmwphyllhaqhe` only after all preflight and backup checks pass. This does not authorise any data import, seed, Production access, deployment, merge, or changes to existing Bandai/inventory/order tables. Stop and ask if any check is ambiguous or fails.

This wording is a template, not an approval. The user must send it explicitly.

### Gate 3B approval — DON import only

Only after Gate 3A has passed and evidence is presented, a separate prompt will be prepared for import approval. It must name the exact importer commit, source artifact SHA-256, expected counts, target project and allowed tables. No Gate 3B approval is requested or implied here.

## 13. Current Stage 4B-1Y status

| Item | Status |
|---|---|
| Gate 1 architecture approval | PASS — user approved Option A |
| Gate 2 design approval | PASS — user approved recommended defaults |
| Gate 3 execution plan | PASS — prepared for review |
| Testing project identity live verification | NOT RUN — explicitly prohibited in this stage |
| Testing schema/security inspection | NOT RUN — explicitly prohibited in this stage |
| Backup verification | NOT RUN — requires Gate 3A approval |
| Migration file creation | NOT RUN — explicitly prohibited in this stage |
| SQL execution | NOT RUN — explicitly prohibited in this stage |
| Migration application | NOT RUN — requires Gate 3A approval |
| DON data import | NOT RUN — requires separate Gate 3B approval |
| Production access/deployment | PROHIBITED |

## 14. Safety statement

During Gate 3 preparation:
- No Supabase connection.
- No database access or reads.
- No database writes.
- No SQL executed or generated for execution.
- No migration file created or applied.
- No import or seed.
- No Production access.
- No deployment.
- No merge or PR closure.
- PR #39 remains open and draft.
- PR #37 and PR #38 remain untouched.

**Next action:** review this Gate 3 plan. If you want the schema migration preflight and Testing-only migration to proceed, submit the Gate 3A approval wording above. Data import remains a separate future approval.
