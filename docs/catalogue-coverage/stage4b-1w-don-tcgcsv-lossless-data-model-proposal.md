# Stage 4B-1W — DON!! / TCGCSV Lossless Data Model and Architecture Proposal

> **Status: PROPOSAL — NOT APPROVED FOR IMPLEMENTATION**
>
> Review-only design. No schema, migration, importer, database, application, or inventory changes are authorised by this document.

- Repository: `andrew420t/the-grand-line-archive`
- Review branch: `feature/don-tcgcsv-offline-importer-stage4b1v-2026-11-30`
- PR: [#39](https://github.com/andrew420t/the-grand-line-archive/pull/39)
- Proposal baseline: successful Stage 4B-1V pinned-source validation, commit `d9dfb5808ae15bfa622e8c5ca1b97be61a0c5349`
- Pinned upstream: `hotavocado/koala-kollect-data@619965ec198047de519dc6eb098c7a56aed9bd58`
- Pinned upstream tree: `d0059fd77462cf377b9dfd65d87a6afabc76077f`
- Pinned `manifest.json` blob: `5b76b3f0ceb268d1bf43bff7c5dd54ab438076e7`
- Successful offline validation: [workflow run #6](https://github.com/andrew420t/the-grand-line-archive/actions/runs/46337243316), run ID `46337243316`.

## A. Executive summary

### Recommendation

Adopt **Option A: a separate DON source-domain model**, with a narrow, explicit bridge to globally shared set reference data where a verified mapping exists. Do not add DON rows to the current language-scoped `catalogue_cards`, `catalogue_printings`, `catalogue_card_observations`, or `catalogue_printing_images` tables.

The separation is not simply stylistic. The current persistence migrations make `language` mandatory and constrain it to `en` or `jp` in the card, printing, observation, image, product, and relationship structures. The upstream contract says DON is absent from the official card lists, is sourced from TCGCSV/TCGplayer, has no standard card number, and must retain its own DON design identity. A TCGCSV observation's `lang: "en"` is source evidence in that feed; it is not sufficient to make the card a Bandai English-language card.

The recommended model therefore separates:
- stable DON design/card identity;
- versioned TCGCSV card observations;
- TCGCSV printing/finish identity;
- DON card-to-set-page placement evidence;
- source locator identity;
- third-party image-source evidence;
- immutable source snapshots and ingest-run provenance.

It may reference a shared global set code or set ID after a reviewed mapping. It must not infer product relationships from set slug or create a Bandai product/printing link merely because a set label matches.

### What this preserves

The pinned source's 165 DON design/set rows, 165 TCGCSV observations, 308 DON printing keys, 308 matching TCGCSV printings, 308 matching locators and variant totals (85 normal, 150 foil, 73 gold) were reconciled in the successful Stage 4B-1V dry-run. All original parsed rows were included in the evidence artifact. This proposal preserves those source identities and their original set attributions without recasting them as Bandai EN/JP facts.

### What it does not change

It does not:
- alter or reinterpret existing Bandai EN/JP records;
- backfill or rewrite `public.products`, `public.cards`, `public.sets`, order records or inventory;
- infer product relationships or Bandai-equivalent images;
- decide whether DON items should display in the same UI views as Bandai cards;
- create migrations or execute SQL;
- connect to Supabase or any database.

### Main risks

1. Duplicate conceptual identities if a future cross-source artwork/design identity is introduced without review.
2. Accidental language conflation if TCGCSV's `lang` evidence is promoted into application language.
3. Third-party image provenance being mistaken for Bandai official image provenance.
4. Incorrect set/product inference from `set_slug`.
5. A lossy update strategy that replaces source snapshots instead of retaining history.
6. A security design that grants public write access or exposes administrator-only source review data.

## B. Evidence and confidence boundaries

### B1. Verified repository facts

The following were inspected in repository files on the proposal branch:

- `supabase/migrations/20261127194000_catalogue_reference_persistence_stage4b1r.sql` creates the initial nine catalogue tables. The initial set includes release sets, language-scoped release products, language-scoped cards and printings, language-scoped printing images, product/set/printing relationships, and administrator-reviewed inventory links.
- `supabase/migrations/20261127195100_catalogue_lossless_source_persistence_stage4b1t.sql` adds raw `source_record jsonb` retention to several catalogue entities and creates `catalogue_card_observations`. That observation table requires `language IN ('en','jp')`, `source_site IN ('en','jp','tcgcsv')`, `source_language IN ('en','ja')`, a language-bearing composite card FK, and non-null `original_name` and `category`.
- The same 1T migration constrains `catalogue_cards` to exactly one of standard `card_number` or `don_design` (number null when DON design is present). However, the surrounding card table still requires application `language IN ('en','jp')`. This does not establish a complete language-neutral DON data model.
- The 1T migration limits `catalogue_printings.source_site` to `en`, `jp`, or `tcgcsv`, but the printing table still requires `language IN ('en','jp')` and a card FK containing that language.
- `catalogue_printing_images.exact_image_url` is constrained to Bandai official host patterns in the 1T extension, while application image paths are separate. The image row remains language-scoped and references a language-scoped printing.
- `20261127195212_catalogue_locator_suffix_provenance_stage4b1t.sql` adds locator suffix family, suffix number and source image URL fields. It does not remove the Bandai URL classification constraints.
- The 1R migration's client policy pattern gives catalogue reference tables SELECT-only access to anon/authenticated, removes client write privileges, and gives service_role privileges. Inventory links have a distinct authenticated/admin read policy. The 1T observations migration adds public read and service_role privileges. These are migration definitions, not live policy verification.
- `src/admin/catalogueDonMetadata.js` converts source set slugs into display codes and retains arrays of all set codes, set slugs, DON designs and source classifications. It deliberately clears singular primary attribution when multiple attributions exist.
- Stage 4B-1V's current planner is offline-only: no Supabase client, credential lookup, SQL generation or DB write path.

### B2. Verified pinned-source contract facts

Source repository: `hotavocado/koala-kollect-data`; commit `619965ec198047de519dc6eb098c7a56aed9bd58`; tree `d0059fd77462cf377b9dfd65d87a6afabc76077f`.

The upstream `CONTRACT.md`, schema, manifest and exact DON JSONL files were inspected.

- The data contract identifies TCGCSV as a DON printing, locator, observation and run source, and explicitly says TCGCSV is not a product site.
- DON card keys are stable minted `card_...` keys. The documented DON natural identity is `don_design`, not a standard card number.
- DON printing keys are minted `prt_...` identities. In the source contract, finish is a printing distinction: normal and foil finishes are separate physical printings; gold is a separate gold product/printing and the contract states gold is always foil.
- A TCGCSV locator encodes TCGplayer product ID and finish, for example `tcgcsv:{productId}:{Normal|Foil}`.
- DON has no official card-list row in the source contract. Its card observations are TCGCSV observations; source `lang` is retained as a field.
- The `don_set` relation is at card level and says which source set page a DON card sits on. The contract distinguishes group, override and promo attribution sources. It explicitly says unknown/unsupported placements stop ingestion instead of being guessed.
- A DON printing has no `printing_product` relationship; the source says TCGCSV has no product rows/listings in the upstream product model.
- TCGplayer image URLs may be absent for a source printing; where supplied they are third-party TCGPlayer CDN URLs. The source contract treats a measured Bandai provenance URL as optional and only records measured matches, never assumed equivalence.

Exact pinned-source JSONL counts (from the pinned manifest and raw files):
- `data/don_sets.jsonl`: 165 rows and 165 distinct card keys.
- `data/card_observations/tcgcsv.jsonl`: 165 observations; source `lang` values present are `en`.
- `data/printings/tcgcsv.jsonl`: 862 total TCGCSV printing rows in the file; 308 are referenced by the DON set rows.
- `data/printing_locators/tcgcsv.jsonl`: 862 total TCGCSV locator rows in the file; 308 match the DON printing keys.
- The 308 DON printing rows split into normal 85, foil 150, gold 73.
- The 165 DON source set attribution rows have source counts: group 90, promo 49, override 26.
- All 308 matched DON image URLs in the inspected file use host `tcgplayer-cdn.tcgplayer.com`.
- Sample source identity: card key `card_060ib5dez619`, DON design `PRB-01:don-card-katakuri`, observation key `card_060ib5dez619:tcgcsv:e2e4c3ffbeafb7b8`, sample TCGCSV locator key `tcgcsv:434340:Normal`.

Important distinction: `don_sets.jsonl` uses one row per DON card's source set-page placement, and its `printing_keys` array lists all associated printings. The current pinned snapshot showed one set slug per row. The application helper nevertheless preserves multiple associations if future/manual data contains them; the proposed model is many-to-many and does not assume a single primary attribution.

### B3. Historical Stage 4B-1V execution evidence

Successful Actions run #6:
- Run ID: `46337243316`
- Commit tested: `d9dfb5808ae15bfa622e8c5ca1b97be61a0c5349`
- Conclusion: success
- Focused DON tests: 8 passed, 0 failed.
- Full suite: 405 passed, 0 failed.
- Lint: passed with 17 warnings and 0 errors.
- Build: passed with a Vite chunk-size advisory.
- Pinned source checkout, commit/tree/manifest verification, importer syntax and offline dry-run all passed.
- Artifact ID: `15340672045`.
- Artifact SHA-256: `ca798030ecb14183a62a9eaa8d9f208e170aababe5c41e12545d8f29052d7095`.

This is CI and dry-run evidence. It is not live database verification.

### B4. Unverified / not asserted

- No live database constraints, policies, indexes, triggers, grants or migration history were inspected for this proposal.
- No live Testing project schema preflight occurred as part of Stage 4B-1W.
- No current runtime state of the application's data tables is asserted.
- The proposal does not claim that any prior migration is currently present on a live project.

## C. Architecture alternatives

### Option A — Separate DON source-domain model (recommended)

Use dedicated source-domain entities for DON identity, TCGCSV observation, printing, set-page attribution, locator and image evidence. A generic source-run/revision record captures source commit/tree/file checksums. Where the UI needs a common set filter, a separately reviewed mapping can connect the DON set-page slug to the existing global set registry without inferring a product relationship.

Benefits:
- Keeps DON identity independent of EN/JP language.
- Allows TCGCSV source observation language to remain literal source evidence.
- Can represent no-image printings without inventing an image.
- Separates a TCGplayer locator from official Bandai image provenance.
- Represents set-page attribution without pretending it is a product-set or product-printing relation.
- Can version source records without re-keying stable identities.
- Leaves existing Bandai rows and constraints untouched.

Costs:
- Requires a separate query path or a read model for combined archive displays.
- Requires additional schema and importer mapping later.
- Requires an explicit set-code mapping and UI decision.

### Option B — Extend the shared catalogue schema

Extend existing shared card/printing/image/observation tables to include an identity domain and nullable language, with namespace-specific uniqueness and foreign keys. Add TCGCSV source classifications and conditional URL rules.

Benefits:
- Potentially simpler combined archive queries.
- Shared card search/read APIs may require fewer adapters.
- Some common attributes such as rarity/variant could be normalized centrally.

Costs and risks:
- Requires loosening/reworking multiple language CHECK constraints and composite foreign keys.
- The current inventory-link model assumes `en`/`jp`; DON inventory semantics are not yet decided.
- The image table has a Bandai-host constraint that would need a carefully conditional provenance model.
- The observation table maps source language into a language-scoped parent.
- A single nullable language risks turning “source site language evidence” into “application card language.”
- Broader blast radius for existing Bandai data, RLS, filters and clients.
- More difficult rollback and greater regression risk.

### Comparison

| Criterion | Option A: dedicated source model | Option B: shared extension |
|---|---|---|
| Data integrity | Strong domain-specific keys and checks | Strong only after substantial conditional constraints |
| Lossless source preservation | Natural fit for source snapshots and records | Possible, but source/identity concerns become cross-cutting |
| Existing catalogue compatibility | Additive; legacy tables stay unchanged | Requires changes to existing key constraints and FKs |
| Query/filter complexity | Requires union/read model | More direct common query path |
| Image provenance | Independent TCGPlayer and Bandai evidence | Conditional source-type logic in shared table |
| Importer complexity | Explicit source-to-domain mapping | More branching across existing importer paths |
| Future source expansion | Add source adapters/domains without recasting EN/JP | Every new domain touches shared invariants |
| Migration risk | Lower, isolated new tables | Higher, existing constraints and clients change |
| Maintenance | More tables, clearer semantics | Fewer concepts on surface, more conditionals |
| Backward compatibility | High if separate tables and API adapter | Requires careful compatibility columns/views and migration |

**Recommendation:** Option A. Its additional table count is justified by the identity and provenance differences. A shared read model can later present Bandai and DON entries together without physically conflating their source-domain records.

## D. Entity and relationship model

### D1. Conceptual entities

1. **DON design** — stable language-neutral catalogue identity. Source key is the existing upstream `card_...` key; `don_design` is a distinct human-readable source identity. Neither is a Bandai card number.
2. **DON observation** — one source's card text/name/metadata observation, versioned by source observation key/hash and first-seen time. The upstream `lang` remains source metadata, not an application language.
3. **DON printing** — one physical TCGCSV finish/variant with a stable upstream printing key and a parent DON design key.
4. **DON set-page assignment** — source evidence that a DON card was shown on a set page; records exact raw `set_slug`, `source`, timestamp and source record. This is not a product relation.
5. **DON locator** — source's stable locator identity, e.g. `tcgcsv:434340:Normal`, joined to one printing. It is not itself a card or image asset.
6. **DON image evidence** — optional third-party image URL and its source classification/verification evidence. Missing image URL is a valid state.
7. **Source revision / ingest run** — identifies repository, immutable commit/tree, manifest, file path/hash, ingestion run and row-level source identity. A source observation or relation is always traceable to a pinned revision.
8. **Optional global set mapping** — explicit, reviewed mapping from source set slug to an existing global set code/ID, with confidence/status and reviewer. It connects display/filter taxonomy only; it does not imply product membership.

### D2. Proposed relationships

- One DON design has many observation versions.
- One DON design has many DON printings.
- One DON design has one or more DON set-page assignment records over time; a source row can refer to all printing keys associated with that card.
- One DON printing has one source locator in the validated pinned snapshot. The proposed key still allows multiple historical locators only if source evolution later proves the identity changed; the active source snapshot must remain exactly-one as a validation rule.
- One DON printing may have zero or one source image record per observed source URL/version. No-image is represented without an invented image URL.
- Every observed object points to a source revision and row/file provenance.
- A set-page assignment may have an optional explicit mapping to a global set. It does not FK to a release product and does not generate product-printing links.

### D3. Mermaid relationship diagram

```mermaid
erDiagram
  DON_DESIGNS ||--o{ DON_OBSERVATIONS : observed_as
  DON_DESIGNS ||--o{ DON_PRINTINGS : printed_as
  DON_DESIGNS ||--o{ DON_SET_ASSIGNMENTS : listed_on
  DON_PRINTINGS ||--o{ DON_LOCATORS : located_by
  DON_PRINTINGS ||--o{ DON_IMAGE_EVIDENCE : image_evidence
  SOURCE_REVISIONS ||--o{ DON_OBSERVATIONS : source_revision
  SOURCE_REVISIONS ||--o{ DON_PRINTINGS : source_revision
  SOURCE_REVISIONS ||--o{ DON_SET_ASSIGNMENTS : source_revision
  SOURCE_REVISIONS ||--o{ DON_LOCATORS : source_revision
  SOURCE_REVISIONS ||--o{ DON_IMAGE_EVIDENCE : source_revision
  GLOBAL_SET_MAPPINGS }o--|| CATALOGUE_RELEASE_SETS : maps_to
  DON_SET_ASSIGNMENTS }o--o| GLOBAL_SET_MAPPINGS : optionally_mapped
```

The diagram expresses the recommended logical model, not deployed tables or verified live foreign keys.

## E. Candidate schema specification (proposal only)

The following table names are illustrative and require Gate 2 approval. They must not be treated as migration instructions.

### E1. `catalogue_source_revisions`

**Purpose:** immutable record of a pinned source revision and the manifest/file evidence from which records were read.

- Primary key: UUID surrogate `id`.
- Required: `source_namespace` (e.g. `koala_kollect_tcgcsv`), `repository`, `commit_sha`, `tree_sha`, `manifest_blob_sha`, `manifest_generated_at`, `import_run_id`, `created_at`.
- Optional: `source_url`, `run_started_at`, `run_completed_at`, `operator`, `notes`.
- Unique: `(source_namespace, repository, commit_sha, tree_sha)`.
- Checks: exact 40-hex commit/tree/blob SHA formats; namespace allowlist; commit/tree cannot be updated after insertion.
- Indexes: `(source_namespace, created_at DESC)`; `(repository, commit_sha)`.
- Cardinality: one row per accepted pinned source revision; a run may consume one revision or multiple revisions only if later designed explicitly.
- Lifecycle: append-only/immutable. Do not overwrite a previous revision.

### E2. `catalogue_source_files`

**Purpose:** retain per-file manifest checksum, row count and path for reproducible provenance.

- Primary key: UUID or composite `(source_revision_id, source_path)`; recommendation: composite natural key if ORM support is acceptable.
- Required: `source_revision_id`, `source_path`, `record_type`, `row_count`, `sha256`.
- Optional: `byte_length`, `schema_version`.
- FK: `source_revision_id -> catalogue_source_revisions.id`, RESTRICT.
- Unique: `(source_revision_id, source_path)`.
- Checks: safe relative path; nonnegative row count/length; 64-hex SHA-256.
- Indexes: `(record_type, source_revision_id)`.
- Cardinality: several files per source revision.
- Lifecycle: immutable per revision.

### E3. `catalogue_don_designs`

**Purpose:** source-domain identity for a language-neutral DON design/card.

- Primary key: UUID surrogate `id`.
- Required: `source_namespace`, `source_card_key` (e.g. `card_060ib5dez619`), `don_design`, `first_seen_at`, `created_from_revision_id`, `source_record jsonb`.
- Optional: `current_observation_id` (only if referential cycle is avoided), `retired_at`, `internal_review_status`.
- FKs: `created_from_revision_id -> catalogue_source_revisions.id`; optional current observation FK should be deferred or represented in a separate current-state view.
- Unique: `(source_namespace, source_card_key)`; `(source_namespace, don_design)`.
- Checks: namespace restricted to approved DON source; `don_design` nonempty and source-shaped; no `language` or Bandai `card_number` field.
- Indexes: `(don_design)`; optionally GIN on source JSON only if a defined query needs it.
- Cardinality: 165 designs in the validated pinned snapshot.
- Lifecycle: stable identity row; source changes become observations, not overwrites to identity.

### E4. `catalogue_don_observations`

**Purpose:** versioned source observations associated with DON design identity.

- Primary key: UUID surrogate `id`.
- Required: `design_id`, `source_observation_key`, `source_site` (TCGCSV), `source_language_evidence` (verbatim source `lang`, currently `en`), `observation_hash`, `original_name`, `category`, `first_seen_at`, `source_revision_id`, `source_file_id`, `source_record jsonb`.
- Optional: typed `colors`, `attributes`, `types`, `cost`, `power`, `effect`, `trigger_text`, `superseded_at`; retain raw JSON regardless.
- FKs: `design_id -> catalogue_don_designs.id`; revision/file provenance FKs.
- Unique: `(source_namespace, source_observation_key)` or `(design_id, source_site, observation_hash)`; choose one canonical contract after confirming source key scope.
- Checks: source site TCGCSV for this table; source language evidence retained as a source token, not constrained to app `en/jp`; hash 16 lowercase hex; `superseded_at >= first_seen_at`.
- Indexes: `(design_id, first_seen_at DESC)`; `(source_site, observation_hash)`.
- Cardinality: one current observation per DON design in pinned snapshot; multiple historical versions permitted.
- Lifecycle: append-only observation versions; old versions are superseded, not overwritten.

### E5. `catalogue_don_printings`

**Purpose:** physical TCGCSV DON printing identity, one per source finish/variant.

- Primary key: UUID surrogate `id`.
- Required: `design_id`, `source_printing_key` (stable `prt_...`), `source_site=tcgcsv`, `rarity=DON`, `variant`, `source_text`, `first_seen_at`, `source_revision_id`, `source_file_id`, `source_record jsonb`.
- Optional: `source_image_url`, `source_product_id` only if independently parsed/verified; do not infer from display text; `retired_at` only if upstream contract introduces a retirement lifecycle.
- FKs: `design_id -> catalogue_don_designs.id`; revision/file FKs.
- Unique: `(source_namespace, source_printing_key)`.
- Checks: source site `tcgcsv`; rarity `DON`; variants restricted to `normal`, `foil`, `gold`; any stronger gold/foil compatibility rule must be sourced and tested at the actual per-product/finish level rather than inferred from only total counts.
- Indexes: `(design_id, variant)`; `(source_site, rarity)`; optionally `(source_product_id)` when the ID is explicit.
- Cardinality: 308 in the validated DON snapshot.
- Lifecycle: stable source printing identity; source metadata changes version through source snapshots/revisions.

### E6. `catalogue_don_set_assignments`

**Purpose:** retain exact DON card placement on source set pages, including attribution source and optional display mapping.

- Primary key: UUID surrogate or deterministic assignment identity.
- Required: `design_id`, `source_set_slug`, `attribution_source` (`group`, `override`, `promo`), `first_seen_at`, `source_revision_id`, `source_file_id`, `source_record jsonb`.
- Optional: `global_set_id`, `mapping_status` (`unreviewed`, `approved`, `rejected`), `mapped_by`, `mapped_at`, `mapping_note`.
- FKs: design and revision/file; optional global set FK only after a reviewed explicit mapping.
- Unique: `(design_id, source_set_slug, source_revision_id)` for snapshot assignment history. A separate current view selects latest accepted assignment; do not use one mutable row to erase prior source evidence.
- Checks: attribution vocabulary fixed to source contract; source set slug is preserved verbatim.
- Indexes: `(source_set_slug)`, `(design_id, source_revision_id)`, `(global_set_id)` where populated.
- Cardinality: 165 source rows in the pinned snapshot.
- Lifecycle: immutable per source revision; changed source placement adds a new revision record.

**Important:** The source table is called a DON set-page assignment, not a product-set relation. The source contract states the set page is where the DON card sits; it does not assert a product or sealed-product relationship.

### E7. `catalogue_don_locators`

**Purpose:** preserve exact TCGCSV locator identity independently from a URL or UI image role.

- Primary key: UUID surrogate `id`.
- Required: `printing_id`, `source_locator_key` (e.g. `tcgcsv:434340:Normal`), `source_site=tcgcsv`, `source_image_id` (e.g. `434340:Normal`), `first_seen_at`, revision/file provenance, `source_record jsonb`.
- Optional: parsed `tcgplayer_product_id`, `finish_token`, only if parser validates them losslessly while retaining raw key.
- FKs: printing and source revision/file.
- Unique: `(source_namespace, source_locator_key, source_revision_id)` for history; separate current uniqueness by source namespace/key if active identity is required.
- Checks: site `tcgcsv`; source locator key must follow validated site format or remain opaque if format versioning is unresolved.
- Indexes: `(printing_id)`, `(source_image_id)`.
- Cardinality: exactly one locator per one of the 308 referenced printings in the pinned snapshot.
- Lifecycle: append-only by source revision; the current snapshot validator enforces exactly one matching locator per referenced printing.

### E8. `catalogue_don_image_evidence`

**Purpose:** store optional image provenance separately from printing and locator identity.

- Primary key: UUID surrogate `id`.
- Required: `printing_id`, `image_source_type` (`tcgplayer_third_party`, future explicitly approved types), `source_revision_id`, `source_file_id`, `source_record jsonb`.
- Optional: `source_image_url`, `verification_status`, `http_status`, `content_type`, `verified_at`, `image_hash`, `observed_at`, `superseded_at`.
- FKs: printing/revision/file.
- Unique: `(printing_id, image_source_type, source_image_url, source_revision_id)` with a specific NULL-handling policy to be chosen at Gate 2.
- Checks: TCGPlayer URLs must be classified `tcgplayer_third_party`; never eligible for the Bandai official URL field/path. Missing URL is valid; do not invent placeholder URL.
- Indexes: `(printing_id, verification_status)`; `(image_source_type, source_image_url)`.
- Cardinality: zero or more observations per printing over time; pinned snapshot has an image URL on the matched DON printing rows, but the model must allow absent future image URLs per upstream contract.
- Lifecycle: versioned evidence. Verification updates create new verification observations or an append-only verification event rather than silently replacing source facts.

### E9. Optional `catalogue_don_ingest_runs`

**Purpose:** operational run record: source fetch completeness, input revision, planner result, diagnostics and artifact digest.

- Primary key: UUID.
- Required: `source_revision_id`, `started_at`, `completed_at`, `status`, `design_count`, `observation_count`, `printing_count`, `locator_count`, `error_count`, `report_sha256`.
- Optional: `workflow_run_id`, `workflow_run_url`, `artifact_id`, `artifact_sha256`, `operator`, `diagnostics jsonb`.
- Unique: `(workflow_run_id)` when present, or explicit run id.
- Checks: nonnegative counts, end >= start, controlled status enum.
- Indexes: `(source_revision_id, started_at DESC)`, `(status, started_at DESC)`.
- Cardinality: one per validation/import attempt.
- Lifecycle: append-only.

### E10. Reuse of global `catalogue_release_sets`

Recommendation: do **not** require new DON set master rows solely for display, but also do not make an unreviewed slug-to-set assumption. If the shared `catalogue_release_sets` registry is available and its semantics are global (not language scoped in the migration), use an optional explicit mapping table or optional `global_set_id` FK on the DON set assignment. Map only after code/meaning is reviewed. Preserve raw `source_set_slug` even when mapped. A mapped set association still does not create `catalogue_release_products` or `catalogue_product_printings` rows.

## F. Identity and uniqueness rules

| Entity | Canonical source identity | Required protection |
|---|---|---|
| DON design | source namespace + upstream card key; preserve `don_design` as separate source identifier | unique in namespace; no card-number synthesis |
| DON observation | upstream observation key `{card_key}:tcgcsv:{hash}` | unique key and retained hash/raw source row |
| DON printing | source namespace + upstream printing key | unique, immutable key; never merge on name |
| Printing variant | printing's source variant value | only approved values; variant is not the entire printing identity |
| Set assignment | design key + verbatim source set slug + source revision | retain every revision; don't collapse to a primary set |
| Locator | source namespace + locator key | unique per current pinned snapshot; preserve exact finish suffix |
| Image evidence | printing + image source type + URL + revision | third-party provenance explicit; no URL fabricated |
| Source revision | repo + commit + tree (+ manifest blob) | immutable; byte/manifest checksums verified |

Rules:
- Display names, card names and normalized slugs are never primary keys.
- A DON design is not automatically the same as a visual artwork design used by a separate cross-language art-correlation process.
- Do not automatically join DON `don_design` to a Bandai card by character/name/art. A separately reviewed match relation may be considered later.
- TCGCSV's `lang` is retained verbatim as source language evidence. It is not the application's canonical `language`.
- Do not overwrite the source row when a name or set attribution changes; preserve the new observation/revision and mark current state through a projection.

## G. Provenance and source preservation

Every retained DON object must be traceable to:
1. repository;
2. source commit and Git tree;
3. manifest blob SHA;
4. source file path;
5. source file SHA-256 and row count;
6. exact source primary key;
7. original parsed `source_record jsonb`;
8. `first_seen_at`/observation time as provided by source;
9. planner/import run and report checksum.

The original source row must remain recoverable from the database record (or its immutable source artifact) even when typed indexed fields are extracted. Do not normalize away source case, punctuation, finish names, omitted values or set attribution.

Image source rules:
- TCGPlayer CDN is a third-party source and is not a Bandai official image URL.
- An absent `image_url` remains absent. The upstream contract documents DON rows whose TCGplayer product has no image and where CDN responds 403.
- Bandai-equivalent provenance is a separate optional verified claim. It can only be added from an independently documented matching process and must not replace the original TCGPlayer image evidence.
- Application proxy/storage paths are delivery locations, not source URLs and not source locators.

## H. Relationships and product assignment

These concepts must remain distinct:

- **Design/card identity:** which DON design a source card key represents.
- **Printing:** one physical DON finish/variant tied to that design.
- **Set-page assignment:** where the DON card appears in a TCGplayer group/source page and how the upstream contract/app maps it.
- **Product relationship:** a separately asserted relation to a source product record. The upstream contract says TCGCSV has no product rows/listings in the product model for DON; no such relationship is proposed.
- **Locator:** stable site-specific locator for the printing; it includes finish.
- **Image evidence:** optional URL/image observation with provenance.

Verified:
- 165 source DON set-page assignments.
- The source attribution values are `group`, `promo`, `override`.
- Source contract rules explain the meaning of each; unknown classifications stop the source ingest rather than being guessed.
- Existing helper maps slugs and preserves all attributions; it intentionally avoids selecting an arbitrary primary set where multiple mappings occur.

Absent in pinned source:
- DON printing-product rows; the contract explicitly says none.
- A Bandai product assignment implied by a TCGplayer group or a set slug.

Unresolved:
- Whether the app should show DON under the global set filter, a separate source-page filter, or both.
- How a source page slug should map to a canonical global set for compound and promo pages.
- Whether any DON should ever link to a Bandai card/art identity and what evidence threshold would be required.

## I. RLS and security design (recommendation only)

Proposed boundaries:
- Public/anon and authenticated users may read only the safe, published DON catalogue projection and approved image display metadata.
- Public users should not necessarily see raw source snapshots, internal reconciliation diagnostics, source review notes, or unresolved mapping decisions.
- Administrators may read source snapshots, mapping review records, reconciliation history and diagnostics.
- Importer access should use a server-side service-role path or controlled job identity only after separate approvals; never expose credentials in the client.
- Browser clients must have no insert/update/delete rights on source evidence or identity tables.
- Inventory links remain separately protected and exact-match/manual-reviewed; no DON inventory linkage is proposed in this stage.
- RLS policy and SQL grants must be designed and tested separately. RLS alone is not a substitute for revoking client write privileges.
- Use restrictive FK deletion behavior and append-only revisions so references cannot silently disappear.
- Do not store secrets, API tokens or connection strings in source snapshots or reports.

No live RLS, grant or policy state was examined during this proposal.

## J. Importer and reconciliation design

The current Stage 4B-1V planner remains the proven preflight layer. A future importer must be a separate, explicitly approved component.

Recommended future pipeline:
1. Pin and verify repository, commit, tree and manifest.
2. Verify each source file's checksum/row count against the manifest.
3. Parse all five required DON files and validate schema before planning writes.
4. Build a deterministic plan using stable source keys. No display-name matching.
5. Reconcile complete sets of rows, printing keys and locators before any persistence.
6. Produce a dry-run artifact containing every source row, count, duplicate/orphan diagnostic and proposed upsert identity.
7. Require explicit import approval tied to a specific source commit, tree, artifact checksum and Testing project identity.
8. Apply only to Testing through a separate controlled server-side job; use transaction boundaries and resumable batches designed at Gate 2.
9. Re-read and compare persisted row counts and keyed identities.
10. Preserve run/artifact evidence and do not delete historical source revisions.

Idempotency:
- Upsert by stable source namespace/key, never by card name or image URL alone.
- Same pinned revision + same row must create no duplicate.
- New observation hash creates a new observation version.
- Changed set assignment creates a new source-revision assignment.
- New finish gets a new printing identity; existing finish keys do not change.
- A changed/missing locator blocks reconciliation unless a source contract change is reviewed.
- The current source snapshot enforces exactly one locator per referenced printing; history can retain locator records across revisions without duplicating active identity.

Conflict policy:
- duplicate keys, unknown variant, foreign card key, orphan printing, missing/duplicate locator, unrecognized set attribution, malformed timestamp, unexpected source host or changed manifest all block the plan.
- Do not silently skip rows or select a first/primary association.
- Unknown fields remain in raw source JSON.
- Source removals should be treated as a proposed lifecycle event only after contract-specific review; no hard deletion.

Rollback:
- Because the design is append-only, an erroneous batch should be marked as rejected/rolled back via run state and a compensating transaction or a revision visibility gate, not by destructive deletion of unrelated catalogue rows.
- Gate 2 must specify exact transaction, batch and recovery mechanics.
- Backup/snapshot and Testing project identity verification are mandatory before any future Testing import.
- Production is out of scope.

## K. Application compatibility

A future read model can union Bandai catalogue cards and DON source-domain cards without conflating identity. Every result should expose a domain/source discriminator and retain the true identity behind the presentation row.

Potential integration:
- **Archive/search:** add DON as a separate source-kind branch in search; display no standard card number where none exists.
- **Set filters:** use approved global set mappings plus a separate raw source set slug filter until mapping coverage is reviewed.
- **Language filter:** DON should not be labelled EN/JP from source `lang`; add a “Source” or “Catalogue origin” concept. Decide whether UI uses “Language-neutral / TCGplayer source” or hides language filter for DON.
- **Printing/variant filter:** show DON finishes from TCGCSV variant values; preserve gold separately.
- **Images:** label source provenance; if no image, use the app's generic fallback, not an invented URL.
- **Scanner:** don't expect a standard Bandai card number. A TCGplayer locator/product ID lookup may be a separate opt-in search path, but user-facing scanner semantics require approval.
- **Image library:** separate TCGPlayer source images from Bandai official images, with independent provenance and moderation.
- **Admin tools:** source revisions, set-mapping review, missing/failed image status and conflict list can be reviewed without changing source identities.
- **Inventory:** no automatic inventory matching. DON inventory linkage is a separate feature and schema approval question.

Existing Bandai query paths and filters can remain unchanged if the application introduces a separate DON repository/read adapter.

## L. Migration impact and rollback assessment

### Existing structures that should remain unchanged

- `catalogue_release_products`, `catalogue_cards`, `catalogue_printings`, `catalogue_card_observations`, `catalogue_printing_images`, `catalogue_product_sets`, `catalogue_product_printings`, `catalogue_set_printings`, `catalogue_inventory_links` should not be changed to accommodate DON under Option A.
- Existing `public.products`, `public.cards`, `public.sets`, orders and order items remain untouched.
- Existing Bandai language check constraints, composite FKs, official image URL restrictions, RLS and grant semantics remain intact.
- `catalogue_release_sets` may be referenced only through explicit reviewed mapping, not changed to carry a DON-specific language.

### Candidate new structures

The candidate tables in Section E are not final. A minimal initial implementation could reduce them only if the lossless requirements, revision history, image/no-image semantics and set attribution can still be met. No table should be added just to mirror every JSONL file if a normalized snapshot/file revision plus typed entity tables achieves the same integrity. Gate 2 must decide normalized vs denormalized provenance and current-state projection.

### Backfill and dependencies

- No backfill into Bandai tables is proposed.
- Source snapshot/file records must be available before entity rows.
- DON design identities precede observations/printings; printings precede locators/images; set assignments reference designs and source revisions.
- Optional shared set mappings are last and separately reviewed.
- Existing inventory does not need backfill.

### Rollback

- Prefer additive table introduction in Testing only after approval.
- Keep all existing Bandai tables and foreign keys unchanged.
- Use versioned rows and source revision visibility rather than in-place mutations.
- A rollback plan must specify table drop order or feature disable/read model rollback, but table drops must not destroy evidence after an import; archive/retention policy is an unresolved decision.
- Any migration rollback or deletion requires its own explicit approval; it is not authorised by proposal approval.

### Testing-only requirement

Before implementation: verify exact Testing project reference out-of-band, inspect current schema/migration history, confirm backup/snapshot and constraints, apply only a reviewed migration, then run read-only row-count/key comparisons. Do not rely on a migration's optional project-ref setting alone as the only guard.

## M. Testing and acceptance matrix

| Area | Test | Acceptance |
|---|---|---|
| Source pin | commit/tree/manifest verification | exact pinned values; any mismatch blocks |
| Source files | file SHA and row count | all files match manifest |
| Design identity | duplicate source key and duplicate `don_design` | no duplicates accepted |
| No card number | DON card identity | no synthetic standard number |
| Observation | source key/hash/version | every current design has exactly one current observation in snapshot |
| Language separation | source `lang` vs app language | preserve source token; no forced en/jp FK |
| Printing | source key and parent design | 308 distinct references resolve exactly once |
| Variants | normal/foil/gold | pinned source: 85/150/73 |
| Locator | printing-to-locator | exactly 1 per referenced printing in the pinned snapshot |
| Set placement | source slug + attribution source | preserve all 165 source rows; unknown mapping blocks or remains unmapped |
| Products | printing-product relations | no inferred DON product relationship |
| Images | URL/source type | TCGPlayer URL is third-party; missing URL stays missing |
| Raw preservation | original JSON | exact parsed source fields retained with revision/file/key provenance |
| Idempotency | replay same source revision | no duplicate identities/assignments |
| Versioning | changed observation/set attribution | append new version; preserve prior record |
| Duplicates/orphans | malformed synthetic fixtures | duplicate/missing/orphan inputs block and report exact key |
| RLS/grants | public/admin/service-role tests | public read only for approved projection; no client writes |
| Backward compatibility | Bandai catalogue regression suite | no changed behavior in existing EN/JP paths |
| Security | client permission tests | no raw source write or admin-data exposure |
| UI | DON/no-number/no-image rendering | no fabricated card number, language or official URL |

Required gate acceptance: a complete test matrix run in isolated Testing, actual live RLS/grant verification, and a source-to-persisted keyed reconciliation report. Unit/synthetic tests alone are insufficient.

## N. Unresolved decisions and approval checklist

| ID | Decision | Evidence / options | Consequence | Approval |
|---|---|---|---|---|
| W1 | Approve separate DON source-domain model? | Option A vs shared schema extension | determines migration boundary | Required at Gate 1 |
| W2 | Use a shared global set registry? | optional reviewed map vs fully separate source page registry | affects set filter and mapping UI | Required |
| W3 | Should the UI call DON “language-neutral”, “TCGplayer source”, or another label? | upstream `lang=en` is source metadata, not a Bandai language | affects language filters, labels and scanner | Required |
| W4 | Do users need a unified card/design page linking Bandai equivalents? | no verified universal identity mapping; some provenance matches are manual/limited | may require a reviewed cross-source relation | Required |
| W5 | Should DON inventory products be linkable? | current inventory-link model assumes EN/JP and admin review; no DON inventory behavior approved | changes inventory identity, admin workflow and order display | Required; separate feature |
| W6 | Are source snapshots retained permanently or according to a retention policy? | append-only is safest but storage policy unspecified | affects deletion/rollback design | Required |
| W7 | Should image verification history be immutable events or mutable current status plus snapshots? | both possible if source image evidence remains retained | affects schema and admin UI | Required |
| W8 | Is source slug-to-global-set mapping manual or code-assisted with manual approval? | group/promo/override semantics are explicit; compound/mapped labels need a rule | affects set filter reliability | Required |
| W9 | Is TCGPlayer product ID stored as parsed typed data? | locator key includes numeric ID and finish; raw key is authoritative | enables search but adds parser contract | Gate 2 |
| W10 | Can cross-group same-art DON designs ever be merged? | source contract says current method intentionally over-splits until art measured | merge risks identity breakage | Do not merge without evidence and approval |
| W11 | What is the public visibility level of raw source JSON and internal provenance? | public catalogue read does not imply public source evidence read | security and disclosure boundary | Required before RLS design |
| W12 | What UI behavior should no-image DON entries use? | no image URL is a valid source state | fallback display policy | Required before UI implementation |

No unresolved item above is silently decided.

## O. Gate 1 review checklist

Gate 1 approval is for this proposal/documentation only.

- [ ] Approve Option A as recommended architecture.
- [ ] Approve Option B for rejection or retain it for additional investigation.
- [ ] Approve optional reviewed mapping to global set registry.
- [ ] Confirm DON is not to be forced into EN/JP language identities.
- [ ] Confirm no DON product relationship is inferred.
- [ ] Decide desired UI language/source label.
- [ ] Decide whether cross-source artwork/card matches are in scope.
- [ ] Decide whether DON inventory linking is in scope or excluded.
- [ ] Confirm source raw snapshot retention policy.
- [ ] Approve moving to Gate 2 implementation design only.

**Gate 1 does not authorise schema design finalisation, migration writing, SQL, database access, import, Testing deployment, inventory changes or Production operations.**

## P. Final recommendation

Proceed with Option A, subject to Gate 1 review. It provides the cleanest boundary around language-neutral DON identity and third-party TCGCSV provenance while allowing the application to present a unified archive through a separate read model.

The next action is for the owner to review this proposal and answer the Gate 1 checklist. After that, and only after approval, a Gate 2 implementation design can be prepared. No migrations, SQL or imports are part of this stage.
