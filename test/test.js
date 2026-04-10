const { calculateRarityScores, analyzeTraits, calculateTraitCounts } = require('../src/index');
const fs = require('fs');
const path = require('path');

const collection = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'sample-collection.json'), 'utf8')
);

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  PASS: ${name}`);
    passed++;
  } catch (e) {
    console.error(`  FAIL: ${name} - ${e.message}`);
    failed++;
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'Assertion failed');
}

console.log('\nNFT Rarity CLI Tests\n');

// Test 1: Basic scoring
test('calculateRarityScores returns correct structure', () => {
  const result = calculateRarityScores(collection);
  assert(result.totalItems === 10, `Expected 10 items, got ${result.totalItems}`);
  assert(result.traitTypes === 5, `Expected 5 trait types, got ${result.traitTypes}`);
  assert(result.method === 'statistical', `Expected statistical method`);
  assert(result.items.length === 10, `Expected 10 scored items`);
});

// Test 2: Ranking order
test('Items are ranked by score descending', () => {
  const result = calculateRarityScores(collection);
  for (let i = 1; i < result.items.length; i++) {
    assert(result.items[i - 1].score >= result.items[i].score,
      `Item ${i - 1} score (${result.items[i - 1].score}) should be >= item ${i} score (${result.items[i].score})`);
  }
});

// Test 3: Unique traits are rarer
test('Item with unique traits (Gold fur, Laser eyes) ranks #1', () => {
  const result = calculateRarityScores(collection);
  assert(result.items[0].id === 1, `Expected token #1 to be rarest, got #${result.items[0].id}`);
});

// Test 4: Common items rank lower
test('Common items (Brown fur, Normal eyes, Cap) rank lower', () => {
  const result = calculateRarityScores(collection);
  const common = result.items.find(i => i.id === 3);
  assert(common.rank > 5, `Common item should rank > 5, got ${common.rank}`);
});

// Test 5: Information Content method
test('IC method produces valid scores', () => {
  const result = calculateRarityScores(collection, 'ic');
  assert(result.method === 'ic', 'Method should be ic');
  assert(result.items[0].score > 0, 'Scores should be positive');
  assert(result.items[0].rank === 1, 'Rank 1 should exist');
});

// Test 6: Jaccard method
test('Jaccard method produces valid scores', () => {
  const result = calculateRarityScores(collection, 'jaccard');
  assert(result.method === 'jaccard', 'Method should be jaccard');
  assert(result.items[0].score > 0, 'Scores should be positive');
});

// Test 7: Normalized scores
test('Normalized scores range from 0 to 100', () => {
  const result = calculateRarityScores(collection);
  assert(result.items[0].normalizedScore === 100, `Top item should be 100, got ${result.items[0].normalizedScore}`);
  assert(result.items[result.items.length - 1].normalizedScore === 0,
    `Last item should be 0, got ${result.items[result.items.length - 1].normalizedScore}`);
});

// Test 8: Trait analysis
test('analyzeTraits returns correct structure', () => {
  const analysis = analyzeTraits(collection);
  assert(analysis.totalItems === 10, `Expected 10 items`);
  assert(analysis.traitTypes === 5, `Expected 5 trait types`);
  assert(analysis.traits.Background, 'Should have Background trait');
  assert(analysis.traits.Fur, 'Should have Fur trait');
});

// Test 9: Trait rarity classification
test('Trait rarity classification works correctly', () => {
  const analysis = analyzeTraits(collection);
  const fur = analysis.traits.Fur;
  const gold = fur.values.find(v => v.value === 'Gold');
  assert(gold, 'Should find Gold fur');
  assert(gold.count === 1, `Gold count should be 1, got ${gold.count}`);
  // 1/10 = 10%, which is "rare" (<=15%)
  assert(gold.rarity === 'rare', `Gold should be rare, got ${gold.rarity}`);
});

// Test 10: Missing trait bonus
test('Missing Hat trait gives bonus score to item #5', () => {
  const result = calculateRarityScores(collection);
  const item5 = result.items.find(i => i.id === 5);
  const missingHat = item5.traits.find(t => t.trait === 'Hat' && t.value === '<none>');
  assert(missingHat, 'Item #5 should have missing Hat trait bonus');
  assert(missingHat.score > 0, 'Missing trait bonus should be positive');
});

// Test 11: Trait counts
test('calculateTraitCounts is accurate', () => {
  const { traitCounts, totalItems } = calculateTraitCounts(collection);
  assert(totalItems === 10, `Expected 10 items`);
  assert(traitCounts.Background.Blue === 7, `Blue background count should be 7, got ${traitCounts.Background.Blue}`);
  assert(traitCounts.Fur.Brown === 7, `Brown fur count should be 7, got ${traitCounts.Fur.Brown}`);
  assert(traitCounts.Fur.Gold === 1, `Gold fur count should be 1, got ${traitCounts.Fur.Gold}`);
});

// Test 12: Empty collection
test('Empty collection returns empty results', () => {
  const result = calculateRarityScores([]);
  assert(result.totalItems === 0, 'Should have 0 items');
  assert(result.items.length === 0, 'Should have no scored items');
});

console.log(`\nResults: ${passed} passed, ${failed} failed, ${passed + failed} total\n`);
process.exit(failed > 0 ? 1 : 0);
