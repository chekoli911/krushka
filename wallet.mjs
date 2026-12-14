// Read the native Mini App launch, not a query parameter or a local test ID.
// This identifies the UI session; signature verification belongs on the bot server.
export function telegramUserId(app) {
  if (!app?.initData) return null;
  try {
    const data = new URLSearchParams(app.initData);
    if (!data.get('hash')) return null;
    const id = JSON.parse(data.get('user'))?.id;
    if (!Number.isSafeInteger(id) || id <= 0) return null;
    const sdkId = app.initDataUnsafe?.user?.id;
    return sdkId == null || sdkId === id ? id : null;
  } catch {
    return null;
  }
}

/**
 * Last-resort fallback base URL (no trailing slash).
 * Live host is published via GitHub Contents API / raw txt and may change often.
 * See docs/balance-api.md.
 */
export let BALANCE_API_URL = 'https://cab2db36152cb8.app.lhr.life';

/** Primary discovery: GitHub Contents API (JSON + base64), short CDN cache. */
export const BALANCE_API_URL_CONTENTS =
  'https://api.github.com/repos/chekoli911/game-discountsArenaSALE/contents/mobi/krushka_balance_api_url.txt';

/** Secondary discovery: raw.githubusercontent.com (ACAO *). */
export const BALANCE_API_URL_DISCOVERY =
  'https://raw.githubusercontent.com/chekoli911/game-discountsArenaSALE/main/mobi/krushka_balance_api_url.txt';

const DISCOVER_TIMEOUT_MS = 8000;
export const BALANCE_TIMEOUT_MS = 20_000;
/** Retry knobs (mutable object so tests can set pauseMs = 0). */
export const balanceRetry = { pauseMs: 1500, limit: 2 };

/** Session cache: set only after a successful balance response. */
let cachedBalanceUrl = null;
let discoverInFlight = null;

/** Accept only https://… without a trailing slash. */
export function normalizeBalanceUrl(url) {
  const raw = String(url ?? '').trim();
  if (!raw || /\s/.test(raw) || raw.endsWith('/')) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    return raw;
  } catch {
    return null;
  }
}

export function resetBalanceDiscovery() {
  cachedBalanceUrl = null;
  discoverInFlight = null;
}

export function cacheBalanceApiUrl(url) {
  const valid = normalizeBalanceUrl(url);
  if (valid) cachedBalanceUrl = valid;
  return cachedBalanceUrl;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function decodeGithubContents(payload) {
  if (!payload || typeof payload !== 'object') return null;
  if (payload.encoding === 'base64' && typeof payload.content === 'string') {
    try {
      const binary = atob(payload.content.replace(/\s/g, ''));
      return binary.trim().split(/\s+/)[0] || null;
    } catch {
      return null;
    }
  }
  return null;
}

async function fetchWithTimeout(fetchImpl, url, options, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetchImpl(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function readDiscoveredUrl(fetchImpl) {
  // 1) GitHub Contents API — fresher than long-lived raw CDN edges.
  try {
    const response = await fetchWithTimeout(
      fetchImpl,
      `${BALANCE_API_URL_CONTENTS}?ref=main&_=${Date.now()}`,
      {
        method: 'GET',
        cache: 'no-store',
        headers: {
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
      },
      DISCOVER_TIMEOUT_MS,
    );
    if (response.ok) {
      const text = decodeGithubContents(await response.json());
      const valid = normalizeBalanceUrl(text);
      if (valid) return valid;
    }
  } catch {
    /* fall through to raw */
  }

  // 2) raw.githubusercontent.com
  try {
    const response = await fetchWithTimeout(
      fetchImpl,
      `${BALANCE_API_URL_DISCOVERY}?t=${Date.now()}`,
      {
        method: 'GET',
        cache: 'no-store',
        headers: { Accept: 'text/plain' },
      },
      DISCOVER_TIMEOUT_MS,
    );
    if (response.ok) {
      const text = (await response.text()).trim().split(/\s+/)[0] || '';
      const valid = normalizeBalanceUrl(text);
      if (valid) return valid;
    }
  } catch {
    /* fall through to constant */
  }

  // 3) Hardcoded fallback
  return normalizeBalanceUrl(BALANCE_API_URL) || '';
}

/**
 * Resolve the balance API base URL.
 * Uses session cache only when a prior balance call succeeded (unless force).
 */
export async function discoverBalanceApiUrl({ force = false, fetchImpl = fetch } = {}) {
  if (!force && cachedBalanceUrl != null) return cachedBalanceUrl;
  if (!force && discoverInFlight) return discoverInFlight;

  discoverInFlight = (async () => readDiscoveredUrl(fetchImpl))().finally(() => {
    discoverInFlight = null;
  });
  return discoverInFlight;
}

// Coin balance comes from Arena-Collection on the owner's Mac — not Firebase.
export class Wallet {
  /**
   * @param {number|null} userId
   * @param {string} initData
   * @param {string} [baseUrl] Fixed base (tests). Omit to auto-discover each session.
   */
  constructor(userId, initData = '', baseUrl) {
    this.userId = userId;
    this.initData = initData || '';
    this.coins = 0;
    this.fixedBase = arguments.length >= 3;
    this.baseUrl = this.fixedBase ? normalizeBalanceUrl(baseUrl) || '' : normalizeBalanceUrl(BALANCE_API_URL) || '';
  }

  /**
   * Re-bind Telegram identity. Mini App reopen / bfcache can leave the first
   * constructor snapshot empty even though WebApp.initData arrives later.
   */
  syncFromTelegram(app) {
    const id = telegramUserId(app);
    const initData = app?.initData || '';
    const changed = id !== this.userId || initData !== this.initData;
    this.userId = id;
    this.initData = initData;
    return changed;
  }

  async resolveBase({ force = false } = {}) {
    if (this.fixedBase) return this.baseUrl;
    this.baseUrl = await discoverBalanceApiUrl({ force });
    return this.baseUrl;
  }

  endpoint(path = 'balance') {
    if (!this.baseUrl) return null;
    return `${this.baseUrl}/${String(path).replace(/^\/+/, '')}`;
  }

  headers() {
    return {
      Accept: 'application/json',
      'X-Telegram-Init-Data': this.initData,
    };
  }

  async requestBalanceOnce() {
    const url = new URL(this.endpoint('balance'));
    url.searchParams.set('tg_id', String(this.userId));
    const response = await fetchWithTimeout(
      fetch,
      url,
      {
        method: 'GET',
        cache: 'no-store',
        headers: this.headers(),
      },
      BALANCE_TIMEOUT_MS,
    );
    if (!response.ok) {
      const err = new Error(`balance_http_${response.status}`);
      err.status = response.status;
      // Network-style and gateway failures (and any !ok) trigger rediscovery retries.
      err.retryable = true;
      throw err;
    }
    const data = await response.json();
    const coins = Number(data?.balance);
    if (!Number.isSafeInteger(coins) || coins < 0) {
      const err = new Error('balance_bad_payload');
      err.retryable = true;
      throw err;
    }
    this.coins = coins;
    if (!this.fixedBase) cacheBalanceApiUrl(this.baseUrl);
    return true;
  }

  async loadBalance() {
    if (!this.userId) return false;

    const attempts = 1 + (this.fixedBase ? 0 : balanceRetry.limit);
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (attempt > 0) {
        await sleep(balanceRetry.pauseMs);
        await this.resolveBase({ force: true });
      } else {
        await this.resolveBase({ force: false });
      }
      if (!this.baseUrl) continue;
      try {
        return await this.requestBalanceOnce();
      } catch (err) {
        if (this.fixedBase) return false;
        if (attempt === attempts - 1) return false;
        // Network / timeout / 502-style failures → rediscover + retry.
        if (err && err.retryable === false) return false;
      }
    }
    return false;
  }

  async mutate(path, amount) {
    if (!this.userId || !Number.isSafeInteger(amount) || amount <= 0) return false;

    const attempts = 1 + (this.fixedBase ? 0 : balanceRetry.limit);
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (attempt > 0) {
        await sleep(balanceRetry.pauseMs);
        await this.resolveBase({ force: true });
      } else {
        await this.resolveBase({ force: false });
      }
      if (!this.endpoint(path)) continue;
      try {
        const response = await fetchWithTimeout(
          fetch,
          this.endpoint(path),
          {
            method: 'POST',
            cache: 'no-store',
            headers: {
              ...this.headers(),
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ tg_id: this.userId, amount }),
          },
          BALANCE_TIMEOUT_MS,
        );
        if (!response.ok) {
          if (this.fixedBase || attempt === attempts - 1) return false;
          continue;
        }
        const data = await response.json();
        const coins = Number(data?.balance);
        if (!Number.isSafeInteger(coins) || coins < 0) return false;
        this.coins = coins;
        if (!this.fixedBase) cacheBalanceApiUrl(this.baseUrl);
        return true;
      } catch {
        if (this.fixedBase || attempt === attempts - 1) return false;
      }
    }
    return false;
  }

  async spendCoins(amount) {
    if (amount > this.coins) return false;
    return this.mutate('spend', amount);
  }

  async addCoins(amount) {
    return this.mutate('credit', amount);
  }
}
