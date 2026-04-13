/**
 * NFT Rarity CLI - Calculate rarity scores for NFT collections
 * Supports multiple data sources: IPFS, HTTP metadata, and local JSON
 */

const https = require('https');
const http = require('http');

// --- HTTP helpers ---

function fetchJSON(url, { timeout = 10000 } = {}) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https') ? https : http;
    const req = client.get(url, { headers: { 'User-Agent': 'nft-rarity-cli/1.0' }, timeout }, (res) => {
      if (res.statusCode === 301 || res.statusCode === 302) {
        return fetchJSON(res.headers.location, { timeout }).then(resolve).catch(reject);
      }
      if (res.statusCode !== 200) {
        return reject(new Error(`HTTP ${res.statusCode} for ${url}`));
      }
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch (e) { reject(new Error(`Invalid JSON from ${url}`)); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error(`Timeout after ${timeout}ms for ${url}`));
    });
  });
}

function fetchWithRetry(url, { timeout = 10000, retries = 3 } = {}) {
  let attempt = 0;
  async function tryFetch() {
    try {
      return await fetchJSON(url, { timeout });
    } catch (err) {
      attempt++;
      if (attempt >= retries) throw err;
      const delay = Math.pow(2, attempt - 1) * 1000; // 1s, 2s, 4s...
      await new Promise(r => setTimeout(r, delay));
      return tryFetch();
    }
  }
  return tryFetch();
}

// --- Rarity calculation engine ---

/**
 * Statistical rarity: 1 / (count_of_trait_value / total_items)
 * Information Content (IC): -log2(probability)
 * Normalized: scale to 0-100
 */

function calculateTraitCounts(items) {
  const traitCounts = {};  // { traitType: { value: count } }
  const traitTotals = {};  // { traitType: totalItemsWithTrait }
  const totalItems = items.length;

  for (const item of items) {
    const attrs = item.attributes || item.traits || [];
    const seenTraits = new Set();
    for (const attr of attrs) {
      const type = attr.trait_type || attr.type || attr.key;
      const value = String(attr.value);
      if (!type) continue;
      if (!traitCounts[type]) traitCounts[type] = {};
      if (!traitCounts[type][value]) traitCounts[type][value] = 0;
      traitCounts[type][value]++;
      if (!seenTraits.has(type)) {
        seenTraits.add(type);
        traitTotals[type] = (traitTotals[type] || 0) + 1;
      }
    }
  }

  return { traitCounts, traitTotals, totalItems };
}

function calculateRarityScores(items, method = 'statistical') {
  const { traitCounts, traitTotals, totalItems } = calculateTraitCounts(items);
  const scores = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const attrs = item.attributes || item.traits || [];
    let score = 0;
    const traitScores = [];

    for (const attr of attrs) {
      const type = attr.trait_type || attr.type || attr.key;
      const value = String(attr.value);
      if (!type || !traitCounts[type] || !traitCounts[type][value]) continue;

      const count = traitCounts[type][value];
      let traitScore;

      if (method === 'ic') {
        // Information Content: -log2(p)
        const p = count / totalItems;
        traitScore = -Math.log2(p);
      } else if (method === 'jaccard') {
        // Inverse frequency weighted
        traitScore = totalItems / count;
      } else {
        // Statistical: 1/p
        const p = count / totalItems;
        traitScore = 1 / p;
      }

      score += traitScore;
      traitScores.push({
        trait: type,
        value,
        count,
        percentage: ((count / totalItems) * 100).toFixed(2) + '%',
        score: Math.round(traitScore * 100) / 100
      });
    }

    // Missing trait bonus
    const allTraitTypes = Object.keys(traitCounts);
    const itemTraitTypes = new Set(attrs.map(a => a.trait_type || a.type || a.key).filter(Boolean));
    for (const type of allTraitTypes) {
      if (!itemTraitTypes.has(type)) {
        const missingCount = totalItems - (traitTotals[type] || 0);
        if (missingCount > 0) {
          const p = missingCount / totalItems;
          const bonus = method === 'ic' ? -Math.log2(p) : 1 / p;
          score += bonus;
          traitScores.push({
            trait: type,
            value: '<none>',
            count: missingCount,
            percentage: ((missingCount / totalItems) * 100).toFixed(2) + '%',
            score: Math.round(bonus * 100) / 100
          });
        }
      }
    }

    scores.push({
      id: item.token_id || item.id || item.name || i,
      name: item.name || `#${item.token_id || i}`,
      score: Math.round(score * 100) / 100,
      traitCount: attrs.length,
      traits: traitScores.sort((a, b) => b.score - a.score)
    });
  }

  // Rank by score descending
  scores.sort((a, b) => b.score - a.score);
  scores.forEach((s, i) => s.rank = i + 1);

  // Normalize to 0-100
  const maxScore = scores[0]?.score || 1;
  const minScore = scores[scores.length - 1]?.score || 0;
  const range = maxScore - minScore || 1;
  scores.forEach(s => {
    s.normalizedScore = Math.round(((s.score - minScore) / range) * 10000) / 100;
  });

  return {
    totalItems,
    traitTypes: Object.keys(traitCounts).length,
    method,
    traitCounts,
    items: scores
  };
}

// --- Trait analysis ---

function analyzeTraits(items) {
  const { traitCounts, totalItems } = calculateTraitCounts(items);
  const analysis = {};

  for (const [traitType, values] of Object.entries(traitCounts)) {
    const sorted = Object.entries(values)
      .map(([value, count]) => ({
        value,
        count,
        percentage: ((count / totalItems) * 100).toFixed(2) + '%',
        rarity: count <= totalItems * 0.01 ? 'legendary' :
                count <= totalItems * 0.05 ? 'epic' :
                count <= totalItems * 0.15 ? 'rare' :
                count <= totalItems * 0.35 ? 'uncommon' : 'common'
      }))
      .sort((a, b) => a.count - b.count);

    analysis[traitType] = {
      uniqueValues: sorted.length,
      values: sorted
    };
  }

  return { totalItems, traitTypes: Object.keys(analysis).length, traits: analysis };
}

// --- Data loading ---

const FALLBACK_GATEWAYS = [
  'https://ipfs.io',
  'https://cloudflare-ipfs.com',
  'https://dweb.link',
  'https://gateway.pinata.cloud'
];

async function loadFromIPFS(cid, count, gateway = 'https://ipfs.io', { timeout = 10000, retries = 3 } = {}) {
  const items = [];
  const errors = [];
  const batchSize = 10;
  const gateways = [gateway, ...FALLBACK_GATEWAYS.filter(g => g !== gateway)];

  async function fetchWithGatewayFallback(tokenId) {
    for (const gw of gateways) {
      const url = `${gw}/ipfs/${cid}/${tokenId}`;
      try {
        const data = await fetchWithRetry(url, { timeout, retries });
        return { ...data, token_id: tokenId };
      } catch (err) {
        if (gw === gateways[gateways.length - 1]) {
          errors.push({ id: tokenId, error: err.message });
          return null;
        }
      }
    }
    return null;
  }

  for (let i = 0; i < count; i += batchSize) {
    const batch = [];
    for (let j = i; j < Math.min(i + batchSize, count); j++) {
      batch.push(fetchWithGatewayFallback(j));
    }
    const results = await Promise.all(batch);
    items.push(...results.filter(Boolean));
  }

  return { items, errors };
}

async function loadFromURL(baseUrl, start, end) {
  const items = [];
  const errors = [];
  const batchSize = 10;

  for (let i = start; i <= end; i += batchSize) {
    const batch = [];
    for (let j = i; j <= Math.min(i + batchSize - 1, end); j++) {
      const url = `${baseUrl}${j}`;
      batch.push(
        fetchJSON(url)
          .then(data => ({ ...data, token_id: j }))
          .catch(err => { errors.push({ id: j, error: err.message }); return null; })
      );
    }
    const results = await Promise.all(batch);
    items.push(...results.filter(Boolean));
  }

  return { items, errors };
}

// --- Exports ---

module.exports = {
  calculateRarityScores,
  analyzeTraits,
  calculateTraitCounts,
  loadFromIPFS,
  loadFromURL,
  fetchJSON,
  fetchWithRetry,
  FALLBACK_GATEWAYS
};
