# NFT Rarity CLI

A powerful command-line tool to calculate rarity scores for NFT collections. Supports multiple scoring methods, trait analysis, and data fetching from IPFS or HTTP endpoints.

## Features

- **3 Rarity Methods**: Statistical (rarity.tools-style), Information Content, and Jaccard
- **Trait Analysis**: Distribution breakdown with rarity classification (Legendary/Epic/Rare/Uncommon/Common)
- **Missing Trait Bonus**: Accounts for items missing certain traits (increases rarity)
- **Multiple Data Sources**: Load from local JSON, IPFS, or HTTP metadata URLs
- **CSV Export**: Export rarity rankings to CSV for spreadsheet analysis
- **Zero Dependencies**: Pure Node.js, no external packages required

## Installation

```bash
git clone https://github.com/aoi-dev-0411/nft-rarity-cli.git
cd nft-rarity-cli
```

Or use directly:
```bash
node src/cli.js --help
```

## Usage

### Score a Collection

```bash
# Statistical method (default, same as rarity.tools)
node src/cli.js score collection.json

# Information Content method
node src/cli.js score collection.json --method ic

# Output as JSON
node src/cli.js score collection.json --json
```

### Analyze Traits

```bash
node src/cli.js traits collection.json
```

Output:
```
--- Background (4 values) ---
Value    Count  %       Rarity
Galaxy   1      10.00%  rare
Red      1      10.00%  rare
Green    1      10.00%  rare
Blue     7      70.00%  common
```

### Top N Rarest

```bash
node src/cli.js top collection.json 5
```

### Look Up Specific Item

```bash
node src/cli.js lookup collection.json 42
```

### Fetch from IPFS

```bash
node src/cli.js fetch-ipfs QmYourCID 10000 > collection.json
node src/cli.js score collection.json
```

### Fetch from URL

```bash
node src/cli.js fetch-url "https://api.example.com/metadata/" 0 9999 > collection.json
```

### Export to CSV

```bash
node src/cli.js export collection.json rankings.csv
```

## Rarity Methods

| Method | Formula | Description |
|--------|---------|-------------|
| `statistical` | 1/P(trait) | Most common method, used by rarity.tools |
| `ic` | -log2(P(trait)) | Information Content, emphasizes rare traits more |
| `jaccard` | N/count(trait) | Inverse frequency weighting |

## Input Format

The tool accepts JSON files with NFT metadata in standard format:

```json
[
  {
    "token_id": 1,
    "name": "My NFT #1",
    "attributes": [
      {"trait_type": "Background", "value": "Blue"},
      {"trait_type": "Eyes", "value": "Laser"}
    ]
  }
]
```

Also supports `traits` array format and wrapped objects (`{ items: [...] }`).

## Programmatic Usage

```javascript
const { calculateRarityScores, analyzeTraits } = require('./src/index');

const collection = require('./my-collection.json');

// Get rarity scores
const scores = calculateRarityScores(collection, 'statistical');
console.log(`Rarest item: ${scores.items[0].name} (score: ${scores.items[0].score})`);

// Analyze traits
const traits = analyzeTraits(collection);
console.log(`Trait types: ${traits.traitTypes}`);
```

## Testing

```bash
npm test
```

## Support

If you find this tool useful, consider donating:

- **ETH/Polygon/Arbitrum**: `0xa977ED7922703Bf4F9A14cFd27c56d3Cc571908C`
- **SOL**: `3TcijsNw7kL97QmaLHNE8gDeKt177w4PsJd8XMWDQjUn`

## License

MIT
