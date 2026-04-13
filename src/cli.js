#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { calculateRarityScores, analyzeTraits, loadFromIPFS, loadFromURL } = require('./index');

const HELP = `
NFT Rarity CLI - Calculate rarity scores for NFT collections

Usage:
  nft-rarity score <file.json> [options]     Score items from local JSON
  nft-rarity traits <file.json>              Analyze trait distribution
  nft-rarity fetch-ipfs <cid> <count>        Fetch metadata from IPFS
  nft-rarity fetch-url <base-url> <start> <end>  Fetch metadata from URL
  nft-rarity top <file.json> [n]             Show top N rarest items
  nft-rarity lookup <file.json> <id>         Look up specific item rarity
  nft-rarity export <file.json> [output]     Export scores to CSV

Options:
  --method <statistical|ic|jaccard>  Rarity calculation method (default: statistical)
  --json                             Output as JSON
  --gateway <url>                    IPFS gateway (default: https://ipfs.io)
  --ipfs-timeout <ms>               IPFS request timeout in ms (default: 10000)
  --ipfs-retries <n>                Number of retries per request (default: 3)
  --help                             Show this help

Methods:
  statistical  - 1/probability (most common, used by rarity.tools)
  ic           - Information Content: -log2(probability)
  jaccard      - Inverse frequency weighting

Examples:
  nft-rarity score collection.json --method ic
  nft-rarity traits collection.json --json
  nft-rarity top collection.json 20
  nft-rarity fetch-ipfs QmXxx 10000 > collection.json
  nft-rarity export collection.json scores.csv
`;

function parseArgs(args) {
  const opts = { method: 'statistical', json: false, gateway: 'https://ipfs.io', ipfsTimeout: 10000, ipfsRetries: 3 };
  const positional = [];

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--method' && args[i + 1]) {
      opts.method = args[++i];
    } else if (args[i] === '--json') {
      opts.json = true;
    } else if (args[i] === '--gateway' && args[i + 1]) {
      opts.gateway = args[++i];
    } else if (args[i] === '--ipfs-timeout' && args[i + 1]) {
      opts.ipfsTimeout = parseInt(args[++i]);
    } else if (args[i] === '--ipfs-retries' && args[i + 1]) {
      opts.ipfsRetries = parseInt(args[++i]);
    } else if (args[i] === '--help' || args[i] === '-h') {
      console.log(HELP);
      process.exit(0);
    } else {
      positional.push(args[i]);
    }
  }

  return { ...opts, positional };
}

function loadJSON(filePath) {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    console.error(`Error: File not found: ${resolved}`);
    process.exit(1);
  }
  const data = JSON.parse(fs.readFileSync(resolved, 'utf8'));
  return Array.isArray(data) ? data : data.items || data.tokens || data.collection || [data];
}

function formatTable(items, columns) {
  const widths = columns.map(c => Math.max(c.label.length, ...items.map(i => String(c.get(i)).length)));
  const header = columns.map((c, i) => c.label.padEnd(widths[i])).join('  ');
  const sep = widths.map(w => '-'.repeat(w)).join('  ');
  const rows = items.map(item =>
    columns.map((c, i) => String(c.get(item)).padEnd(widths[i])).join('  ')
  );
  return [header, sep, ...rows].join('\n');
}

function rarityTier(normalizedScore) {
  if (normalizedScore >= 95) return 'Legendary';
  if (normalizedScore >= 85) return 'Epic';
  if (normalizedScore >= 70) return 'Rare';
  if (normalizedScore >= 40) return 'Uncommon';
  return 'Common';
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const [command, ...rest] = args.positional;

  if (!command) {
    console.log(HELP);
    process.exit(0);
  }

  switch (command) {
    case 'score': {
      if (!rest[0]) { console.error('Error: Provide a JSON file'); process.exit(1); }
      const items = loadJSON(rest[0]);
      const result = calculateRarityScores(items, args.method);

      if (args.json) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(`\nCollection: ${rest[0]}`);
        console.log(`Items: ${result.totalItems} | Trait Types: ${result.traitTypes} | Method: ${result.method}\n`);
        const table = formatTable(result.items.slice(0, 50), [
          { label: 'Rank', get: i => `#${i.rank}` },
          { label: 'ID', get: i => i.id },
          { label: 'Name', get: i => (i.name || '').slice(0, 25) },
          { label: 'Score', get: i => i.score },
          { label: 'Normalized', get: i => i.normalizedScore },
          { label: 'Tier', get: i => rarityTier(i.normalizedScore) },
          { label: 'Traits', get: i => i.traitCount }
        ]);
        console.log(table);
        if (result.items.length > 50) {
          console.log(`\n... and ${result.items.length - 50} more items. Use --json for full output.`);
        }
      }
      break;
    }

    case 'traits': {
      if (!rest[0]) { console.error('Error: Provide a JSON file'); process.exit(1); }
      const items = loadJSON(rest[0]);
      const analysis = analyzeTraits(items);

      if (args.json) {
        console.log(JSON.stringify(analysis, null, 2));
      } else {
        console.log(`\nTrait Analysis: ${rest[0]}`);
        console.log(`Items: ${analysis.totalItems} | Trait Types: ${analysis.traitTypes}\n`);

        for (const [traitType, data] of Object.entries(analysis.traits)) {
          console.log(`--- ${traitType} (${data.uniqueValues} values) ---`);
          const table = formatTable(data.values.slice(0, 20), [
            { label: 'Value', get: v => v.value.slice(0, 30) },
            { label: 'Count', get: v => v.count },
            { label: '%', get: v => v.percentage },
            { label: 'Rarity', get: v => v.rarity }
          ]);
          console.log(table);
          if (data.values.length > 20) {
            console.log(`  ... ${data.values.length - 20} more values`);
          }
          console.log('');
        }
      }
      break;
    }

    case 'top': {
      if (!rest[0]) { console.error('Error: Provide a JSON file'); process.exit(1); }
      const n = parseInt(rest[1]) || 10;
      const items = loadJSON(rest[0]);
      const result = calculateRarityScores(items, args.method);

      console.log(`\nTop ${n} Rarest Items (${args.method} method)\n`);
      for (const item of result.items.slice(0, n)) {
        console.log(`#${item.rank} | ${item.name} (ID: ${item.id})`);
        console.log(`   Score: ${item.score} | Normalized: ${item.normalizedScore}/100 | ${rarityTier(item.normalizedScore)}`);
        console.log(`   Rarest traits:`);
        for (const t of item.traits.slice(0, 3)) {
          console.log(`     - ${t.trait}: ${t.value} (${t.percentage}, score: ${t.score})`);
        }
        console.log('');
      }
      break;
    }

    case 'lookup': {
      if (!rest[0] || rest[1] === undefined) {
        console.error('Error: Provide a JSON file and item ID');
        process.exit(1);
      }
      const items = loadJSON(rest[0]);
      const result = calculateRarityScores(items, args.method);
      const target = rest[1];
      const found = result.items.find(i => String(i.id) === target);

      if (!found) {
        console.error(`Item "${target}" not found`);
        process.exit(1);
      }

      if (args.json) {
        console.log(JSON.stringify(found, null, 2));
      } else {
        console.log(`\nItem: ${found.name} (ID: ${found.id})`);
        console.log(`Rank: #${found.rank} of ${result.totalItems}`);
        console.log(`Score: ${found.score} | Normalized: ${found.normalizedScore}/100 | ${rarityTier(found.normalizedScore)}`);
        console.log(`\nTraits:`);
        for (const t of found.traits) {
          console.log(`  ${t.trait}: ${t.value} (${t.percentage}, score: ${t.score})`);
        }
      }
      break;
    }

    case 'fetch-ipfs': {
      if (!rest[0] || !rest[1]) {
        console.error('Error: Provide CID and item count');
        process.exit(1);
      }
      console.error(`Fetching ${rest[1]} items from IPFS (${rest[0]})...`);
      console.error(`  timeout: ${args.ipfsTimeout}ms, retries: ${args.ipfsRetries}, gateway: ${args.gateway}`);
      const { items, errors } = await loadFromIPFS(rest[0], parseInt(rest[1]), args.gateway, {
        timeout: args.ipfsTimeout,
        retries: args.ipfsRetries
      });
      if (errors.length) console.error(`Errors: ${errors.length} items failed`);
      console.log(JSON.stringify(items, null, 2));
      break;
    }

    case 'fetch-url': {
      if (!rest[0] || !rest[1] || !rest[2]) {
        console.error('Error: Provide base URL, start ID, and end ID');
        process.exit(1);
      }
      console.error(`Fetching items ${rest[1]}-${rest[2]} from ${rest[0]}...`);
      const { items, errors } = await loadFromURL(rest[0], parseInt(rest[1]), parseInt(rest[2]));
      if (errors.length) console.error(`Errors: ${errors.length} items failed`);
      console.log(JSON.stringify(items, null, 2));
      break;
    }

    case 'export': {
      if (!rest[0]) { console.error('Error: Provide a JSON file'); process.exit(1); }
      const items = loadJSON(rest[0]);
      const result = calculateRarityScores(items, args.method);
      const output = rest[1] || rest[0].replace(/\.json$/, '') + '_rarity.csv';

      const csv = [
        'rank,id,name,score,normalized_score,tier,trait_count',
        ...result.items.map(i =>
          `${i.rank},"${i.id}","${(i.name || '').replace(/"/g, '""')}",${i.score},${i.normalizedScore},"${rarityTier(i.normalizedScore)}",${i.traitCount}`
        )
      ].join('\n');

      fs.writeFileSync(path.resolve(output), csv);
      console.log(`Exported ${result.items.length} items to ${output}`);
      break;
    }

    default:
      console.error(`Unknown command: ${command}`);
      console.log(HELP);
      process.exit(1);
  }
}

main().catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});
