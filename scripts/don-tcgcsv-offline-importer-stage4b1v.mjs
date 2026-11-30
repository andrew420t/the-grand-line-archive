#!/usr/bin/env node
// Offline-only DON!! / TCGCSV source mapper. No Supabase client, credentials,
// network access, SQL generation, or database write capability.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const SOURCE_COMMIT = '619965ec198047de519dc6eb098c7a56aed9bd58';
export const SOURCE_TREE = 'd0059fd77462cf377b9dfd65d87a6afabc76077f';
export const EXPECTED = Object.freeze({ designs: 165, observations: 165, printings: 308, locators: 308 });

const FILES = Object.freeze({
  donSets: 'don_sets.jsonl',
  cards: 'cards.jsonl',
  observations: 'card_observations/tcgcsv.jsonl',
  printings: 'printings/tcgcsv.jsonl',
  locators: 'printing_locators/tcgcsv.jsonl'
});

function uniqueIndex(rows, key, label, errors) {
  const map = new Map();
  for (const row of rows) {
    const value = row?.[key];
    if (typeof value !== 'string' || !value) {
      errors.push(`${label}: missing ${key}`);
      continue;
    }
    if (map.has(value)) errors.push(`${label}: duplicate ${key} ${value}`);
    else map.set(value, row);
  }
  return map;
}

function parseTime(value, label, errors) {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) {
    errors.push(`${label}: invalid first_seen_at`);
  }
}

export function buildDonTcgcsvPlan(data, {
  sourceCommit = SOURCE_COMMIT,
  sourceTree = SOURCE_TREE
} = {}) {
  const errors = [];
  if (sourceCommit !== SOURCE_COMMIT) errors.push('Unapproved source commit');
  if (sourceTree !== SOURCE_TREE) errors.push('Unapproved source tree');

  for (const name of Object.keys(FILES)) {
    if (!Array.isArray(data?.[name])) errors.push(`Missing source array: ${name}`);
  }
  if (errors.length) return { status: 'BLOCKED_VALIDATION', errors };

  const donRows = data.donSets;
  const donByCard = uniqueIndex(donRows, 'key', 'DON designs', errors);
  const cardByKey = uniqueIndex(data.cards, 'key', 'Cards', errors);
  const observationByKey = uniqueIndex(data.observations, 'key', 'TCGCSV observations', errors);
  const printingByKey = uniqueIndex(data.printings, 'key', 'TCGCSV printings', errors);
  uniqueIndex(data.locators, 'key', 'TCGCSV locators', errors);

  const referencedPrintingKeys = new Set();
  const printingToDesign = new Map();
  const designPlans = [];
  const printingPlans = [];
  const locatorPlans = [];
  const locatorCountsByPrinting = new Map();
  const assignmentKeys = new Set();

  for (const design of donRows) {
    const card = cardByKey.get(design.key);
    if (!card) errors.push(`DON design ${design.key}: card identity missing`);
    else if (card.category !== 'don' || !card.don_design || card.don_design !== design.don_design) {
      errors.push(`DON design ${design.key}: card category/design mismatch`);
    }

    const observationMatches = [...observationByKey.values()].filter(row => row.card_key === design.key);
    if (observationMatches.length !== 1) {
      errors.push(`DON design ${design.key}: expected one TCGCSV observation, found ${observationMatches.length}`);
    }
    for (const observation of observationMatches) {
      if (observation.site !== 'tcgcsv' || observation.lang !== 'en' || observation.category !== 'don') {
        errors.push(`Observation ${observation.key}: unexpected source/site/language/category`);
      }
      parseTime(observation.first_seen_at, `Observation ${observation.key}`, errors);
    }

    if (!Array.isArray(design.printing_keys) || design.printing_keys.length === 0) {
      errors.push(`DON design ${design.key}: no printing keys`);
    }
    const setAssignments = [];
    for (const printingKey of design.printing_keys || []) {
      referencedPrintingKeys.add(printingKey);
      const previousDesign = printingToDesign.get(printingKey);
      if (previousDesign && previousDesign !== design.key) errors.push(`DON printing ${printingKey}: assigned to multiple DON designs`);
      else printingToDesign.set(printingKey, design.key);
      const assignmentKey = `${printingKey}|${design.set_slug}`;
      if (assignmentKeys.has(assignmentKey)) errors.push(`Duplicate DON set assignment ${assignmentKey}`);
      assignmentKeys.add(assignmentKey);
      setAssignments.push({
        printingKey,
        setSlug: design.set_slug ?? null,
        donDesign: design.don_design ?? null,
        attributionSource: design.source ?? null,
        firstSeenAt: design.first_seen_at ?? null
      });
    }
    parseTime(design.first_seen_at, `DON design ${design.key}`, errors);
    designPlans.push({
      sourceCardKey: design.key,
      donDesign: design.don_design,
      sourceCategory: 'don',
      sourceRecord: design,
      observationKeys: observationMatches.map(row => row.key),
      setAssignments
    });
  }

  for (const printingKey of referencedPrintingKeys) {
    const printing = printingByKey.get(printingKey);
    if (!printing) {
      errors.push(`DON printing ${printingKey}: TCGCSV printing missing`);
      continue;
    }
    if (printing.card_key !== printingToDesign.get(printingKey)) {
      errors.push(`DON printing ${printingKey}: card identity does not match its DON design association`);
    }
    if (printing.site !== 'tcgcsv' || printing.rarity !== 'DON') {
      errors.push(`DON printing ${printingKey}: unexpected site or rarity`);
    }
    if (!donByCard.has(printing.card_key)) errors.push(`DON printing ${printingKey}: card is not in DON design source`);
    parseTime(printing.first_seen_at, `DON printing ${printingKey}`, errors);
    printingPlans.push({
      sourcePrintingKey: printing.key,
      sourceCardKey: printing.card_key,
      sourceSite: printing.site,
      rarity: printing.rarity,
      variant: printing.variant,
      sourceImageUrl: printing.image_url ?? null,
      sourceRecord: printing
    });
  }

  for (const locator of data.locators) {
    if (locator.site !== 'tcgcsv') errors.push(`Locator ${locator.key}: unexpected site`);
    if (!referencedPrintingKeys.has(locator.printing_key)) continue;
    locatorCountsByPrinting.set(locator.printing_key, (locatorCountsByPrinting.get(locator.printing_key) || 0) + 1);
    parseTime(locator.first_seen_at, `Locator ${locator.key}`, errors);
    const printing = printingByKey.get(locator.printing_key);
    if (!printing) errors.push(`Locator ${locator.key}: printing missing`);
    locatorPlans.push({
      sourceLocatorKey: locator.key,
      sourcePrintingKey: locator.printing_key,
      sourceSite: locator.site,
      imageId: locator.image_id,
      sourceImageUrl: printing?.image_url ?? null,
      sourceRecord: locator,
      imageUrlClassification: 'THIRD_PARTY_TCGPLAYER_SOURCE_NOT_BANDAI_OFFICIAL'
    });
  }

  for (const printingKey of referencedPrintingKeys) {
    const count = locatorCountsByPrinting.get(printingKey) || 0;
    if (count !== 1) errors.push(`DON printing ${printingKey}: expected exactly one TCGCSV locator, found ${count}`);
  }

  const counts = {
    donDesigns: designPlans.length,
    observations: designPlans.reduce((n, row) => n + row.observationKeys.length, 0),
    distinctDonPrintingKeys: referencedPrintingKeys.size,
    matchedPrintings: printingPlans.length,
    matchedLocators: locatorPlans.length,
    setAssignments: designPlans.reduce((n, row) => n + row.setAssignments.length, 0),
    printingVariants: Object.fromEntries([...new Set(printingPlans.map(row => row.variant))].sort()
      .map(variant => [variant, printingPlans.filter(row => row.variant === variant).length]))
  };

  const expectedVariants = { normal: 85, foil: 150, gold: 73 };
  for (const [variant, expected] of Object.entries(expectedVariants)) {
    if ((counts.printingVariants[variant] || 0) !== expected) {
      errors.push(`Pinned acceptance count printingVariants.${variant}: expected ${expected}, got ${counts.printingVariants[variant] || 0}`);
    }
  }

  for (const [key, expected] of Object.entries({
    donDesigns: EXPECTED.designs,
    observations: EXPECTED.observations,
    distinctDonPrintingKeys: EXPECTED.printings,
    matchedPrintings: EXPECTED.printings,
    matchedLocators: EXPECTED.locators
  })) {
    if (counts[key] !== expected) errors.push(`Pinned acceptance count ${key}: expected ${expected}, got ${counts[key]}`);
  }

  return {
    stage: '4B-1V-DON-OFFLINE-1',
    mode: 'OFFLINE_DRY_RUN_ONLY',
    status: errors.length ? 'BLOCKED_VALIDATION' : 'DON_TCGCSV_RECONCILED_DRY_RUN',
    source: { repository: 'hotavocado/koala-kollect-data', commit: sourceCommit, tree: sourceTree },
    counts,
    designPlans,
    printingPlans,
    locatorPlans,
    safeguards: {
      databaseConnectionUsed: false,
      databaseWritesPerformed: 0,
      sqlGenerated: false,
      productionAccessed: false,
      languageNeutralDesignIdentity: true,
      tcgcsvObservationLanguagePreservedAsSourceEvidence: true,
      thirdPartyImagesNeverLabelledBandaiOfficial: true,
      productRelationshipsInferred: false,
      setAssignmentsPreserveAllSourceAssociations: true,
      sourceRecordsRetained: true
    },
    errors
  };
}

function readJsonl(file) {
  return fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(line => line.trim())
    .map((line, index) => {
      try { return JSON.parse(line); }
      catch (error) { throw new Error(`${file} line ${index + 1}: ${error.message}`); }
    });
}

export function loadDonTcgcsvSource(sourceDir) {
  const data = {};
  for (const [name, relativePath] of Object.entries(FILES)) {
    const file = path.join(sourceDir, 'data', relativePath);
    if (!fs.existsSync(file)) throw new Error(`Required pinned source file missing: data/${relativePath}`);
    data[name] = readJsonl(file);
  }
  return data;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const args = process.argv.slice(2);
    const value = name => { const i = args.indexOf(name); return i < 0 ? null : args[i + 1]; };
    if (!args.includes('--dry-run')) throw new Error('Only --dry-run is supported');
    const sourceDir = value('--source-dir');
    if (!sourceDir) throw new Error('--source-dir is required');
    const plan = buildDonTcgcsvPlan(loadDonTcgcsvSource(sourceDir), {
      sourceCommit: value('--source-commit') || SOURCE_COMMIT,
      sourceTree: value('--source-tree') || SOURCE_TREE
    });
    const output = JSON.stringify(plan, null, 2) + '\n';
    if (value('--output')) {
      fs.mkdirSync(path.dirname(path.resolve(value('--output'))), { recursive: true });
      fs.writeFileSync(value('--output'), output);
    }
    process.stdout.write(output);
    if (plan.status !== 'DON_TCGCSV_RECONCILED_DRY_RUN') process.exitCode = 1;
  } catch (error) {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exitCode = 1;
  }
}
