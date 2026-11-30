import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDonTcgcsvPlan, EXPECTED } from '../scripts/don-tcgcsv-offline-importer-stage4b1v.mjs';

function fixture() {
  const donSets = [];
  const cards = [];
  const observations = [];
  const printings = [];
  const locators = [];
  for (let i = 0; i < EXPECTED.designs; i++) {
    const cardKey = `card_${String(i).padStart(12, '0')}`;
    const designKey = `DON-${i}`;
    const printingKeys = [];
    const observationHash = i.toString(16).padStart(16, '0');
    cards.push({ key: cardKey, don_design: designKey, category: 'don', facts_site: 'tcgcsv' });
    observations.push({
      key: `${cardKey}:tcgcsv:${observationHash}`, card_key: cardKey,
      site: 'tcgcsv', lang: 'en', observation_hash: observationHash,
      name: `DON!! Card ${i}`, category: 'don', first_seen_at: '2026-10-09T01:15:10Z'
    });
    donSets.push({
      key: cardKey, printing_keys: printingKeys, don_design: designKey,
      set_slug: i % 2 ? 'prb-02' : 'prb-01', source: 'group',
      first_seen_at: '2026-10-10T17:46:07Z'
    });
  }
  for (let i = 0; i < EXPECTED.printings; i++) {
    const cardIndex = i % EXPECTED.designs;
    const cardKey = cards[cardIndex].key;
    const printingKey = `prt_${i.toString(36).padStart(12, '0')}`;
    donSets[cardIndex].printing_keys.push(printingKey);
    printings.push({
      key: printingKey, card_key: cardKey, site: 'tcgcsv', rarity: 'DON',
      variant: i < 85 ? 'normal' : i < 235 ? 'foil' : 'gold',
      image_url: `https://tcgplayer-cdn.tcgplayer.com/product/${i}_in_1000x1000.jpg`,
      first_seen_at: '2026-10-09T01:15:21Z'
    });
    locators.push({
      key: `tcgcsv:${i}:Normal`, printing_key: printingKey, site: 'tcgcsv',
      image_id: `${i}:Normal`, first_seen_at: '2026-10-09T01:15:25Z'
    });
  }
  return { donSets, cards, observations, printings, locators };
}

test('reconciles pinned DON design, observation, printing and locator populations offline', () => {
  const plan = buildDonTcgcsvPlan(fixture());
  assert.equal(plan.status, 'DON_TCGCSV_RECONCILED_DRY_RUN');
  assert.deepEqual(plan.counts, {
    donDesigns: 165, observations: 165, distinctDonPrintingKeys: 308,
    matchedPrintings: 308, matchedLocators: 308, setAssignments: 308,
    printingVariants: { foil: 150, gold: 73, normal: 85 }
  });
  assert.equal(plan.safeguards.databaseWritesPerformed, 0);
  assert.equal(plan.safeguards.databaseConnectionUsed, false);
  assert.equal(plan.safeguards.productionAccessed, false);
  assert.equal(plan.safeguards.productRelationshipsInferred, false);
  assert.equal(plan.locatorPlans[0].imageUrlClassification, 'THIRD_PARTY_TCGPLAYER_SOURCE_NOT_BANDAI_OFFICIAL');
});

test('rejects an unapproved source tree', () => {
  const plan = buildDonTcgcsvPlan(fixture(), { sourceTree: 'not-the-pinned-tree' });
  assert.equal(plan.status, 'BLOCKED_VALIDATION');
  assert.ok(plan.errors.includes('Unapproved source tree'));
});

test('blocks incorrect source variant populations', () => {
  const data = fixture();
  data.printings[0].variant = 'foil';
  const plan = buildDonTcgcsvPlan(data);
  assert.equal(plan.status, 'BLOCKED_VALIDATION');
  assert.ok(plan.errors.some(error => error.includes('printingVariants.normal')));
});

test('blocks a missing DON observation instead of manufacturing one', () => {
  const data = fixture();
  data.observations.pop();
  const plan = buildDonTcgcsvPlan(data);
  assert.equal(plan.status, 'BLOCKED_VALIDATION');
  assert.ok(plan.errors.some(error => error.includes('expected one TCGCSV observation')));
});

test('blocks a printing that has no matching locator', () => {
  const data = fixture();
  data.locators.pop();
  const plan = buildDonTcgcsvPlan(data);
  assert.equal(plan.status, 'BLOCKED_VALIDATION');
  assert.ok(plan.errors.some(error => error.includes('expected exactly one TCGCSV locator, found 0')));
});

test('blocks duplicate locators for a DON printing', () => {
  const data = fixture();
  data.locators.push({ ...data.locators[0], key: 'duplicate-locator-key' });
  const plan = buildDonTcgcsvPlan(data);
  assert.equal(plan.status, 'BLOCKED_VALIDATION');
  assert.ok(plan.errors.some(error => error.includes('expected exactly one TCGCSV locator')));
});

test('rejects any source commit other than the pinned source', () => {
  const plan = buildDonTcgcsvPlan(fixture(), { sourceCommit: 'not-the-pinned-commit' });
  assert.equal(plan.status, 'BLOCKED_VALIDATION');
  assert.ok(plan.errors.includes('Unapproved source commit'));
});

test('retains each source set attribution and does not infer product links', () => {
  const plan = buildDonTcgcsvPlan(fixture());
  const assignments = plan.designPlans.flatMap(row => row.setAssignments);
  assert.equal(assignments.length, 308);
  assert.ok(assignments.every(row => row.setSlug === 'prb-01' || row.setSlug === 'prb-02'));
  assert.ok(assignments.every(row => row.attributionSource === 'group'));
  assert.equal(plan.safeguards.productRelationshipsInferred, false);
});
