import fs from 'node:fs/promises';
import path from 'node:path';

const BASE_URL = 'https://pokeapi.co/api/v2';
const CACHE_DIR = path.resolve(process.cwd(), '.import-cache');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function extractIdFromUrl(url) {
  if (!url) return null;
  const match = String(url).match(/\/(\d+)\/?$/);
  return match ? Number.parseInt(match[1], 10) : null;
}

/**
 * Fetch JSON from URL with exponential backoff retry and polite rate limiting.
 */
export async function fetchJsonWithRetry(url, { retries = 4, baseDelayMs = 600 } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'PokemonDraftArena-Importer/1.0',
          Accept: 'application/json',
        },
      });

      if (response.status === 429 || response.status >= 500) {
        const retryAfter = Number.parseInt(response.headers.get('retry-after') || '0', 10);
        const waitMs = Math.max(retryAfter * 1000, baseDelayMs * 2 ** attempt);
        if (attempt < retries) {
          await sleep(waitMs);
          continue;
        }
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} fetching ${url}`);
      }

      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt < retries) {
        await sleep(baseDelayMs * 2 ** attempt);
      }
    }
  }
  throw lastError;
}

/**
 * Fetch and cache a PokéAPI resource JSON on disk to prevent redundant API calls across runs.
 */
export async function fetchCachedResource(resourceType, idOrUrl, { useCache = true } = {}) {
  const url = String(idOrUrl).startsWith('http')
    ? idOrUrl
    : `${BASE_URL}/${resourceType}/${idOrUrl}`;
  const id = extractIdFromUrl(url) ?? String(idOrUrl).replace(/[^a-z0-9_-]/gi, '_');
  const cachePath = path.join(CACHE_DIR, resourceType, `${id}.json`);

  if (useCache) {
    try {
      const raw = await fs.readFile(cachePath, 'utf8');
      return JSON.parse(raw);
    } catch {
      // Cache miss — proceed to fetch
    }
  }

  const data = await fetchJsonWithRetry(url);
  if (useCache) {
    await fs.mkdir(path.dirname(cachePath), { recursive: true });
    await fs.writeFile(cachePath, JSON.stringify(data), 'utf8');
  }
  return data;
}

/**
 * Automatically paginate a PokéAPI list endpoint to retrieve ALL available resource stubs.
 */
export async function fetchAllPaginatedList(resourceType, pageSize = 200) {
  const results = [];
  let nextUrl = `${BASE_URL}/${resourceType}?limit=${pageSize}&offset=0`;

  while (nextUrl) {
    const page = await fetchJsonWithRetry(nextUrl);
    if (Array.isArray(page.results)) {
      results.push(...page.results);
    }
    nextUrl = page.next;
  }

  return results;
}

/**
 * Verify that an image URL actually exists (HTTP 200) without downloading the image body.
 */
const artworkVerifyCache = new Map();

export async function verifyImageUrlExists(url, { retries = 2 } = {}) {
  if (!url) return false;
  if (artworkVerifyCache.has(url)) {
    return artworkVerifyCache.get(url);
  }

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { method: 'HEAD' });
      if (res.ok) {
        artworkVerifyCache.set(url, true);
        return true;
      }
      if (res.status === 404) {
        artworkVerifyCache.set(url, false);
        return false;
      }
      if (res.status === 429 || res.status >= 500) {
        await sleep(400 * 2 ** attempt);
        continue;
      }
      artworkVerifyCache.set(url, false);
      return false;
    } catch {
      if (attempt < retries) {
        await sleep(400 * 2 ** attempt);
      }
    }
  }

  artworkVerifyCache.set(url, false);
  return false;
}

/**
 * Run async tasks with controlled concurrency and gentle pacing.
 */
export async function mapWithConcurrency(
  items,
  concurrency,
  worker,
  { delayMs = 25, onProgress } = {}
) {
  const results = new Array(items.length);
  let nextIndex = 0;
  let completed = 0;

  async function runWorker() {
    while (true) {
      const current = nextIndex++;
      if (current >= items.length) break;

      results[current] = await worker(items[current], current);
      completed += 1;

      if (onProgress && (completed % 25 === 0 || completed === items.length)) {
        onProgress(completed, items.length);
      }
      if (delayMs > 0) {
        await sleep(delayMs);
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length || 1) }, () =>
    runWorker()
  );
  await Promise.all(workers);
  return results;
}
