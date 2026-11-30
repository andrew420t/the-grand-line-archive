# Stage 4B-1X — DON!! / TCGCSV Testing Implementation Design

> **Status: GATE 2 DESIGN — NOT APPROVED FOR IMPLEMENTATION**
>
> Gate 1 decision recorded: approve Option A, separate DON source-domain model; keep DON language-neutral and TCGCSV provenance separate.
>
> This document is a detailed implementation design for review. It does not authorise SQL, migrations, database connections, schema inspection, imports, application changes, or deployment.

- Repository: `andrew420t/the-grand-line-archive`
- Branch: `feature/don-tcgcsv-offline-importer-stage4b1v-2026-11-30`
- PR: [#39](https://github.com/andrew420t/the-grand-line-archive/pull/39)
- Gate 1 proposal: [Stage 4B-1W proposal](stage4b-1w-don-tcgcsv-lossless-data-model-proposal.md)
- Proposal commit reviewed: `10c8404d31eff67f764c1e689e6f7d37560d8087`
- Pinned source: `hotavocado/koala-kollect-data@619965ec198047de519dc6eb098c7a56aed9bd58`
- Pinned tree: `d0059fd77462cf377b9dfd65d87a6afabc76077f`
- Stage 4B-1V successful validation run: [46337243316](https://github.com/andrew420t/the-grand-line-archive/actions/runs/46337243316)

## 1. Gate 1 decision and scope

The user's Gate 1 decision is:

> Proceed with Option A. Keep DON language-neutral and TCGCSV provenance separate. Do not implement or modify any database yet.

This design therefore specifies Option A only. It does not reopen the architecture choice unless a concrete implementation blocker is found.

### In scope for this design

- Exact additive Testing-only migration plan.
- Candidate table definitions and key/constraint strategy.
- RLS and SQL privilege design.
- Offline planner to persistence mapping.
- Testing and acceptance plan.
- Testing project identity preflight.
- Backup, rollback and recovery plan.
- File/system impact inventory.

### Explicitly out of scope

- Creating migration files.
- Writing or executing SQL.
- Connecting to Supabase or any database.
- Inspecting live database state.
- Running importer against a database.
- Changing application code or UI.
- Linking DON records to inventory, orders, Bandai cards or products.
- Any Production access or deployment.
- Merging or closing PRs.

## 2. Baseline facts carried forward

Stage 4B-1V reported:
- 405 full test-suite tests passed, 0 failed.
- 8 focused DON tests passed.
- Lint passed with 17 warnings, 0 errors.
- Build passed.
- Actual pinned-source offline reconciliation passed.
- 165 DON design identities.
- 165 TCGCSV observations.
- 308 distinct DON printing keys.
- 308 matching TCGCSV printings.
- 308 matching TCGCSV locators.
- Variant totals: normal 85, foil 150, gold 73.

The run tested commit `d9dfb5808ae15bfa622e8c5ca1b97be61a0c5349`, not this Gate 2 documentation commit. It is historical Stage 4B-1V evidence, not evidence that any schema has been implemented.

Repository migration definitions reviewed in Stage 4B-1W show the existing Bandai catalogue is language-scoped and has official-image restrictions. The source contract treats DON as a separate TCGCSV source domain. No live database state is asserted.

## 3. Proposed implementation file inventory

No files in this section are created by this Gate 2 design. These are the proposed future changes, conditional on Gate 3 approval.

### 3.1 Migrations

Recommended single additive migration initially, subject to final SQL review:

`supabase/migrations/20261201090000_catalogue_don_source_domain_stage4b1x.sql`

Rationale:
- The new tables form one dependency group.
- A single transaction can create all new tables, indexes, constraints, RLS and grants atomically.
- It avoids a partially deployed schema where source rows exist without provenance or security.
- It must not alter any existing Bandai table or constraint.

If repository migration conventions or database platform limits require splitting, the split must be dependency ordered and separately reviewed before Gate 3. No migration filename is reserved or created by this document.

### 3.2 Future importer files

Potential future files, only after Gate 3:
- `scripts/don-tcgcsv-testing-importer-stage4b1x.mjs` — separate persistence-capable importer, not a modification to the offline planner.
- `scripts/lib/don-tcgcsv-persistence-mapper-stage4b1x.mjs` — deterministic mapping from validated dry-run plan to typed records.
- `tests/donTcgcsvPersistenceMapper.test.js`
- `tests/donTcgcsvTestingImporter.test.js`

The existing offline planner `scripts/don-tcgcsv-offline-importer-stage4b1v.mjs` remains offline-only and must not gain a database client or credentials.

### 3.3 Future application files

No application/UI file is needed for initial persistence. A read-only repository/service adapter may be designed later, after the schema is populated and a separate UI scope is approved. No DON inventory linkage is included.

## 4. Proposed tables and exact field design

All names and fields below are design-level. Types are PostgreSQL recommendations, not executable SQL. All IDs use UUID unless a composite natural key is explicitly preferred. Raw source JSON is retained.

### 4.1 `catalogue_source_revisions`

Purpose: immutable pinned source revision record.

| Column | Type | Required | Rule |
|---|---|---:|---|
| id | uuid | yes | PK |
| source_namespace | text | yes | allowlisted, initially `koala_kollect_tcgcsv` |
| repository | text | yes | exact owner/repo |
| commit_sha | text | yes | 40 lowercase hex |
| tree_sha | text | yes | 40 lowercase hex |
| manifest_blob_sha | text | yes | 40 lowercase hex |
| manifest_generated_at | timestamptz | yes | source manifest time |
| source_url | text | no | informational URL |
| created_at | timestamptz | yes | server timestamp |
| created_by | text | no | non-secret actor label |

Constraints:
- PK `id`.
- Unique `(source_namespace, repository, commit_sha, tree_sha, manifest_blob_sha)`.
- Check SHA formats.
- No UPDATE/DELETE for ordinary client roles; service write is narrowly granted only to the future importer role.
- Index `(source_namespace, created_at DESC)` and `(repository, commit_sha)`.

Lifecycle: append-only.

### 4.2 `catalogue_source_files`

Purpose: manifest/file-level provenance.

| Column | Type | Required | Rule |
|---|---|---:|---|
| id | uuid | yes | PK |
| source_revision_id | uuid | yes | FK to source revision |
| source_path | text | yes | exact relative path |
| record_type | text | yes | controlled source file kind |
| row_count | bigint | yes | >= 0 |
| sha256 | text | yes | 64 lowercase hex |
| byte_length | bigint | no | >= 0 |
| schema_version | text | no | manifest/schema version |

Constraints:
- FK `source_revision_id` with ON DELETE RESTRICT.
- Unique `(source_revision_id, source_path)`.
- Index `(record_type, source_revision_id)`.
- File rows immutable after source revision acceptance.

### 4.3 `catalogue_don_designs`

Purpose: stable language-neutral DON design identity.

| Column | Type | Required | Rule |
|---|---|---:|---|
| id | uuid | yes | PK |
| source_namespace | text | yes | TCGCSV DON source namespace |
| source_card_key | text | yes | upstream `card_...` key |
| don_design | text | yes | exact upstream design identity |
| created_from_revision_id | uuid | yes | FK source revision |
| source_file_id | uuid | yes | FK source file |
| source_record | jsonb | yes | original DON design/set source row or canonical source identity evidence |
| first_seen_at | timestamptz | yes | source timestamp where available |
| created_at | timestamptz | yes | server timestamp |

Constraints:
- Unique `(source_namespace, source_card_key)`.
- Unique `(source_namespace, don_design)`.
- No `language`, `card_number`, `product_id` or Bandai printing FK.
- FKs RESTRICT.
- Index `(don_design)`.

Lifecycle: stable identity. Changes to descriptive fields belong in observations, not identity updates.

### 4.4 `catalogue_don_observations`

Purpose: append-only source observation versions.

| Column | Type | Required | Rule |
|---|---|---:|---|
| id | uuid | yes | PK |
| design_id | uuid | yes | FK DON design |
| source_namespace | text | yes | TCGCSV source namespace |
| source_observation_key | text | yes | exact upstream key |
| source_language_evidence | text | no | verbatim `lang`; not app language |
| observation_hash | text | yes | source hash |
| original_name | text | yes | source text |
| category | text | yes | source category |
| source_revision_id | uuid | yes | FK revision |
| source_file_id | uuid | yes | FK file |
| observed_at | timestamptz | yes | source timestamp |
| source_record | jsonb | yes | exact parsed JSON |

Constraints:
- Unique `(source_namespace, source_observation_key)`.
- FK `design_id`; revision/file FKs RESTRICT.
- Index `(design_id, observed_at DESC)`.
- Preserve source language token as text; no FK to Bandai `en/jp`.
- Source observations immutable; latest projection is a view/query, not an overwritten row.

### 4.5 `catalogue_don_printings`

Purpose: TCGCSV physical printing/finish identity.

| Column | Type | Required | Rule |
|---|---|---:|---|
| id | uuid | yes | PK |
| design_id | uuid | yes | FK DON design |
| source_namespace | text | yes | TCGCSV |
| source_printing_key | text | yes | exact upstream `prt_...` key |
| source_site | text | yes | constrained to `tcgcsv` |
| rarity | text | yes | constrained to `DON` |
| variant | text | yes | `normal`, `foil`, `gold` |
| source_revision_id | uuid | yes | FK revision |
| source_file_id | uuid | yes | FK file |
| first_seen_at | timestamptz | yes | source timestamp |
| source_record | jsonb | yes | exact source row |

Constraints:
- Unique `(source_namespace, source_printing_key)`.
- FK design/revision/file, RESTRICT.
- Check site and rarity.
- Check variant allowlist; unknown variant blocks importer.
- Index `(design_id, variant)`.
- No `language`, Bandai card FK, or product FK.
- No product relationship is created from set slug.

### 4.6 `catalogue_don_set_assignments`

Purpose: card-to-source-set-page attribution, not a product relation.

| Column | Type | Required | Rule |
|---|---|---:|---|
| id | uuid | yes | PK |
| design_id | uuid | yes | FK DON design |
| source_set_slug | text | yes | verbatim source slug |
| attribution_source | text | yes | `group`, `promo`, `override` |
| source_revision_id | uuid | yes | FK revision |
| source_file_id | uuid | yes | FK file |
| first_seen_at | timestamptz | yes | source timestamp |
| source_record | jsonb | yes | exact source row |

Constraints:
- Unique `(design_id, source_set_slug, source_revision_id)`.
- Attribution source allowlist.
- FK design/revision/file, RESTRICT.
- Index `(source_set_slug)`, `(design_id, source_revision_id)`.
- No FK to products, release products, product sets or product printings.
- Do not collapse multiple attributions to one primary set.

Optional set mapping is deferred to a separate decision. If approved, use a dedicated mapping table with explicit review status, reviewer and timestamp; do not insert an implicit product relationship.

### 4.7 `catalogue_don_locators`

Purpose: exact source locator identity for a DON printing.

| Column | Type | Required | Rule |
|---|---|---:|---|
| id | uuid | yes | PK |
| printing_id | uuid | yes | FK DON printing |
| source_namespace | text | yes | TCGCSV |
| source_locator_key | text | yes | exact locator key |
| source_site | text | yes | `tcgcsv` |
| source_image_id | text | yes | exact source image ID |
| source_revision_id | uuid | yes | FK revision |
| source_file_id | uuid | yes | FK file |
| first_seen_at | timestamptz | yes | source timestamp |
| source_record | jsonb | yes | exact source row |

Constraints:
- Unique `(source_namespace, source_locator_key, source_revision_id)`.
- Current revision reconciliation enforces exactly one locator for each referenced printing.
- FK printing/revision/file RESTRICT.
- Index `(printing_id)`.
- Raw key is authoritative; parsed product/finish tokens are optional derived fields and must never replace it.

### 4.8 `catalogue_don_image_evidence`

Purpose: optional source image observation and provenance.

| Column | Type | Required | Rule |
|---|---|---:|---|
| id | uuid | yes | PK |
| printing_id | uuid | yes | FK DON printing |
| image_source_type | text | yes | initially `tcgplayer_third_party` |
| source_image_url | text | no | exact URL, nullable |
| verification_status | text | yes | controlled state |
| source_revision_id | uuid | yes | FK revision |
| source_file_id | uuid | yes | FK file |
| observed_at | timestamptz | yes | source observation |
| verified_at | timestamptz | no | HTTP verification time |
| http_status | integer | no | actual status only |
| content_type | text | no | observed header |
| image_sha256 | text | no | content digest if actually computed |
| source_record | jsonb | yes | source locator/printing row provenance |

Constraints:
- URL host classification must ensure TCGPlayer CDN is third-party, never Bandai official.
- Nullable URL is valid; do not synthesize placeholder.
- FK printing/revision/file RESTRICT.
- Index `(printing_id, verification_status)`.
- Avoid nullable-column uniqueness ambiguity; use deterministic source evidence key or a separate event identity.
- Verification changes are append-only evidence events or new revision rows.

### 4.9 `catalogue_don_ingest_runs`

Purpose: record offline validation or future approved persistence run.

| Column | Type | Required | Rule |
|---|---|---:|---|
| id | uuid | yes | PK |
| source_revision_id | uuid | yes | FK revision |
| workflow_run_id | bigint | no | GitHub Actions run ID |
| workflow_run_url | text | no | run URL |
| started_at | timestamptz | yes | timestamp |
| completed_at | timestamptz | no | timestamp |
| status | text | yes | controlled state |
| design_count | integer | yes | >= 0 |
| observation_count | integer | yes | >= 0 |
| printing_count | integer | yes | >= 0 |
| locator_count | integer | yes | >= 0 |
| error_count | integer | yes | >= 0 |
| report_sha256 | text | no | artifact digest |
| diagnostics | jsonb | no | safe structured diagnostics |

Constraints:
- FK revision RESTRICT.
- Unique workflow run ID when populated.
- Counts nonnegative; completion cannot precede start.
- Index `(source_revision_id, started_at DESC)`, `(status, started_at DESC)`.
- Append-only after finalization, except a narrowly controlled completion update if run is first recorded at start.

### 4.10 Optional reviewed global set mapping

Do not include in the initial migration unless user separately approves its exact semantics.

Candidate table: `catalogue_don_global_set_mappings`.

Fields: `id`, `source_set_slug`, `global_release_set_id`, `mapping_status`, `reviewed_by`, `reviewed_at`, `review_note`, `source_revision_id`.

- No automatic slug equality mapping.
- No product relationship.
- One source slug may map to zero, one or multiple canonical sets only if the source meaning is explicitly reviewed; this cardinality must be decided first.
- Rejected/unmapped slugs remain visible to admin review and remain preserved as raw source assignments.

## 5. Foreign-key and deletion policy

- All source evidence FKs use ON DELETE RESTRICT.
- No cascading delete from a source revision to designs, observations, printings, locators or images.
- No hard-delete endpoint for source records.
- Corrections are represented by a new source revision, a supersession/status event, or a reviewed compensating record.
- A source revision cannot be removed while any retained evidence refers to it.
- If retention/deletion is later required, it needs a separate retention policy and approval.

## 6. RLS and database privilege plan

The future migration must enable RLS on every new table.

Recommended policy matrix:

| Role | Published DON read projection | Raw source records/revisions | Set mapping review | Insert/update/delete |
|---|---|---|---|---|
| anon | SELECT only if public catalogue display is approved | none | none | none |
| authenticated | SELECT published projection | none by default | none | none |
| admin user | SELECT, review access | SELECT | SELECT/UPDATE through reviewed admin path | no direct browser writes |
| controlled importer/service role | minimum required source writes | minimum required writes | no implicit mapping approval | scoped server-side only |

Security requirements:
- Revoke client INSERT/UPDATE/DELETE on all source-domain tables.
- Grant only required SELECT privileges.
- Service-role credentials never appear in browser bundles, logs or artifacts.
- Admin identity must be derived from the project's existing trusted server-side admin mechanism, not a user-supplied boolean.
- Do not assume a table-level grant is made safe by RLS alone.
- Avoid granting anon/authenticated access to raw JSONB snapshots and internal diagnostics by default.
- Add explicit policies per table; no broad “all catalogue tables” policy without review.
- Test RLS using anon, ordinary authenticated user, admin and importer/service contexts.
- Keep inventory links in existing protected boundary; no DON inventory policy is introduced.

The exact admin policy mechanism and service-role job identity depend on live project configuration and remain blocked until Gate 3 preflight. This design does not claim they have been verified.

## 7. Importer/persistence architecture

The Stage 4B-1V planner remains the source of truth for offline validation. Do not add DB access to it.

Future approved pipeline:

1. Checkout exact upstream commit and verify commit, tree and manifest blob.
2. Verify manifest hashes and counts for all required source files.
3. Run the existing offline planner and preserve its full report.
4. Map planner output into the proposed domain tables using source keys only.
5. Validate the complete transaction plan before opening a DB connection.
6. Require a run-specific approval record containing:
   - exact Testing project reference;
   - exact source commit/tree/manifest;
   - dry-run artifact SHA-256;
   - migration version;
   - expected row counts;
   - operator approval.
7. Verify the connected project's identity from independent project metadata. Fail closed if identity cannot be confirmed.
8. Apply additive migration only after a separately approved migration step.
9. Apply data import only after separately approved import step.
10. Read back all persisted keys/counts and compare to dry-run plan.
11. Persist run/artifact evidence.
12. Stop on any unexpected row, duplicate, orphan, count mismatch or permission mismatch.

Idempotency:
- Source identities are unique by namespace + upstream key.
- Replaying the same pinned revision must not create duplicates.
- New source observation hash creates a new observation record.
- New source revision creates new source revision/file evidence.
- Existing design/printing keys retain identity.
- Set assignment changes append a revision-specific record.
- No source deletion is interpreted as permission to delete a stored record.
- Image URL changes create new evidence; never overwrite prior source URL provenance.

Transaction model:
- Initial recommendation is one transaction for schema migration.
- Data import transaction/batching is deferred to Gate 3 implementation approval and depends on measured payload size and platform limits.
- If batch import is required, each batch must be idempotent, checkpointed and safely resumable.
- A final reconciliation must prove all expected source keys persisted exactly once.

## 8. Testing plan and measurable acceptance criteria

### 8.1 Static/unit tests

- Every primary source key is unique.
- Duplicate card/design/printing/observation/locator keys fail.
- Unknown variant/source namespace/attribution fails.
- Every printing references one known DON design.
- Every source observation references one known DON design.
- Every locator references one known DON printing.
- Every referenced printing has exactly one locator in the validated snapshot.
- Set assignment preserves exact source slug and attribution.
- Product relationships remain zero unless separately sourced and approved.
- TCGPlayer URLs classify as third-party.
- Missing URL remains null.
- No language value is promoted to app language.
- Original raw JSON is retained exactly at parsed-object level.
- Same revision replay is idempotent.
- Changed observation hash creates a version.
- Historical assignment and image evidence are not overwritten.

### 8.2 Database integration tests (future Testing only)

- All FKs reject orphan references.
- All uniqueness constraints reject duplicate source identities.
- All checks reject wrong namespace, language columns, invalid variant and invalid image source.
- RLS matrix works for anon/authenticated/admin/importer.
- Client writes are denied even when authenticated.
- Raw source evidence not publicly exposed.
- No DON record can be inserted into existing Bandai EN/JP tables by the importer.
- Existing catalogue queries and inventory flows remain unchanged.

### 8.3 Acceptance gates

A future implementation is acceptable only if:
- Source revision commit/tree/manifest match the approved pin exactly.
- 165 designs, 165 observations, 308 printings and 308 locators reconcile, or a new reviewed source pin explains the exact changed populations.
- Variant totals match 85 normal, 150 foil, 73 gold for the approved pin.
- No duplicate or orphan records.
- Every source row is accounted for; no silent drops.
- Raw source provenance recoverable for every imported entity.
- Zero inferred product relationships.
- Zero TCGPlayer images classified as Bandai official.
- All RLS/privilege tests pass.
- Existing Bandai tests pass with no regressions.
- Read-back comparison equals the approved dry-run plan exactly.

## 9. Testing-only preflight and safety controls

Before any future database operation:
1. Obtain the exact Testing project reference from a trusted, independently checked project dashboard/configuration.
2. Confirm the connected Supabase project ref matches the approved Testing ref. Fail closed if unavailable or ambiguous.
3. Confirm no Production credentials/configuration are present in the execution environment.
4. Inspect current Testing migration history and schema only after explicit Gate 3 approval.
5. Capture a Testing backup/snapshot and verify restoration procedure.
6. Check for table/name collisions and pre-existing partial migration state.
7. Review actual grants, RLS policies, triggers and constraints.
8. Apply only the reviewed additive migration.
9. Re-read migration history and schema after apply.
10. Do not import until a separate import approval is given.

A migration guard that depends on an optional session setting is not sufficient as the sole project identity check. The runner must independently verify the target project identity and fail closed before migration or import.

No live database connection or preflight has occurred for this design.

## 10. Rollback and recovery

### Schema rollback

- Before migration: no action.
- After migration but before import: disable feature/read paths; drop new tables only if they are empty and only with explicit approval.
- After import: do not drop tables or delete evidence automatically. Prefer feature disablement and a reviewed compensating strategy.
- Any destructive rollback requires a fresh backup and explicit user approval.
- Never run rollback against Production; Production is outside scope.

### Data rollback

- Import run IDs and source revision IDs isolate the imported cohort.
- Mark a failed run as rejected/inactive through a reviewed state mechanism; do not delete unrelated rows.
- If correction is needed, create a new source revision or compensating record.
- Preserve the original artifact and checksum.
- Verify post-recovery row counts and source-key reconciliation.

### Recovery test

Before Gate 3 approval, demonstrate in an isolated disposable Testing environment:
- restore from snapshot;
- rerun the same source revision idempotently;
- recover from a deliberately interrupted batch;
- reject a deliberately corrupted row;
- reconcile persisted keys after recovery.

## 11. Expected file and system impact

| Area | Proposed impact | Gate 2 status |
|---|---|---|
| New additive migration | one migration creating DON source tables, constraints, indexes, RLS/grants | designed only |
| Existing Bandai migrations | no edits | protected |
| Existing offline importer | no edits; remains offline-only | protected |
| Future persistence importer | separate script/module | proposed only |
| Tests | new mapper/importer/integration tests | proposed only |
| Application UI | no change in this phase | deferred |
| Inventory/order tables | no change | explicitly excluded |
| Supabase Testing | eventual target only after Gate 3 | not accessed |
| Production Supabase | never a target | prohibited |
| Cloudflare/production deployment | none | prohibited |

## 12. Open design decisions requiring user confirmation

Gate 1 selected Option A but did not settle every implementation detail. These decisions must be resolved before a final migration can be authorised.

| ID | Decision | Recommended default | Why it still needs confirmation |
|---|---|---|---|
| X1 | Include global set mapping in first migration? | No; keep source slug only initially | mapping cardinality and UI semantics unresolved |
| X2 | Public access to DON catalogue? | No public exposure until UI publication is approved; raw source stays private | product visibility not yet specified |
| X3 | Retention of source snapshots | Append-only; no automated deletion | retention/cost policy not specified |
| X4 | Image verification history | Append-only evidence | mutable status could erase audit trail |
| X5 | Store parsed TCGPlayer product ID/finish tokens? | Keep raw locator authoritative; add parsed columns only if query needs them | parser/version maintenance cost |
| X6 | DON inventory linking | Exclude | requires separate identity and order workflow design |
| X7 | Cross-source Bandai artwork/card matching | Exclude | no general verified identity mapping |
| X8 | Admin review mechanism | Reuse existing trusted server-side admin guard, after live review | live admin policy mechanism not verified |
| X9 | Migration table count | 9 core tables; global set mapping deferred | final review may merge source file/revision metadata only if no provenance is lost |
| X10 | Import transaction/batching | single transaction if within platform limits; otherwise checkpointed idempotent batches | requires measured payload and platform constraints |

## 13. Gate 2 completion checklist

- [x] Gate 1 approval recorded in conversation.
- [x] Option A detailed migration design prepared.
- [x] Candidate entities, columns, keys and relationships specified.
- [x] RLS and grants matrix specified.
- [x] Importer separation and idempotency specified.
- [x] Test and acceptance matrix specified.
- [x] Testing-only preflight specified.
- [x] Rollback/recovery approach specified.
- [ ] User confirms unresolved X1–X10 decisions or approves recommended defaults.
- [ ] User explicitly approves proceeding to Gate 3 preparation.

## 14. Required approval — Gate 2

Please review this design and choose one:

1. **Approve Gate 2 design** — approve the design direction and recommended defaults, allowing preparation of a Gate 3 execution plan only. This still does not authorise any database access, SQL, migration, import or deployment.
2. **Request changes** — identify design items to revise.
3. **Reject** — stop this DON persistence design.

Even if Gate 2 is approved, Gate 3 must separately specify and authorise the exact Testing-only migration/import actions. No database operations are authorised by Gate 2 approval.

## 15. Safety statement

During Stage 4B-1X design:
- No Supabase connection or database access.
- No database reads or writes.
- No SQL generated for execution.
- No migration file created or applied.
- No import or seed.
- No Production access.
- No deployment.
- No merge.
- PR #39 remains open and draft.
- PR #37 and PR #38 remain untouched.

**Next action:** review this Gate 2 design and explicitly approve it, request changes, or reject it. Only after approval may a Gate 3 execution plan be prepared.
