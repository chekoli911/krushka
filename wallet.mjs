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
 * Fallback base URL of the Arena-Collection balance API (no trailing slash).
 * Live tunnel host is also published at BALANCE_API_URL_DISCOVERY and may change.
 * See docs/balance-api.md.
 */
export let BALANCE_API_URL = 'https://7001ebbe0238d2.app.lhr.life';

/** Plain-text HTTPS URL of the current tunnel; raw.githubusercontent.com sends ACAO *. */
export const BALANCE_API_URL_DISCOVERY =
  'https://raw.githubusercontent.com/chekoli911/game-discountsArenaSALE/main/mobi/krushka_balance_api_url.txt';

const DISCOVER_TIMEOUT_MS = 3000;

/** Session cache: null = not resolved yet; string = last good/fallback base. */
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

export async function discoverBalanceApiUrl({ force = false, fetchImpl = fetch } = {}) {
  const fallback = normalizeBalanceUrl(BALANCE_API_URL) || '';
  if (!force && cachedBalanceUrl != null) return cachedBalanceUrl;
  if (!force && discoverInFlight) return discoverInFlight;

  discoverInFlight = (async () => {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), DISCOVER_TIMEOUT_MS);
      let text = '';
      try {
        const response = await fetchImpl(`${BALANCE_API_URL_DISCOVERY}?t=${Date.now()}`, {
          method: 'GET',
          cache: 'no-store',
          signal: ctrl.signal,
          headers: { Accept: 'text/plain' },
        });
        if (response.ok) text = (await response.text()).trim().split(/\s+/)[0] || '';
      } finally {
        clearTimeout(timer);
      }
      cachedBalanceUrl = normalizeBalanceUrl(text) || fallback;
      return cachedBalanceUrl;
    } catch {
      cachedBalanceUrl = fallback;
      return cachedBalanceUrl;
    } finally {
      discoverInFlight = null;
    }
  })();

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

  async loadBalance() {
    if (!this.userId) return false;
    await this.resolveBase();
    if (!this.baseUrl) return false;

    const once = async () => {
      const url = new URL(this.endpoint('balance'));
      url.searchParams.set('tg_id', String(this.userId));
      const response = await fetch(url, {
        method: 'GET',
        cache: 'no-store',
        headers: this.headers(),
      });
      if (!response.ok) return false;
      const data = await response.json();
      const coins = Number(data?.balance);
      if (!Number.isSafeInteger(coins) || coins < 0) return false;
      this.coins = coins;
      return true;
    };

    try {
      return await once();
    } catch {
      if (this.fixedBase) return false;
      // Tunnel host may have rotated — refresh discovery once and retry.
      await this.resolveBase({ force: true });
      if (!this.baseUrl) return false;
      try {
        return await once();
      } catch {
        return false;
      }
    }
  }

  // Optional write path on the same host (see docs/balance-api.md).
  async mutate(path, amount) {
    if (!this.userId || !Number.isSafeInteger(amount) || amount <= 0) return false;
    await this.resolveBase();
    if (!this.endpoint(path)) return false;

    const once = async () => {
      const response = await fetch(this.endpoint(path), {
        method: 'POST',
        cache: 'no-store',
        headers: {
          ...this.headers(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ tg_id: this.userId, amount }),
      });
      if (!response.ok) return false;
      const data = await response.json();
      const coins = Number(data?.balance);
      if (!Number.isSafeInteger(coins) || coins < 0) return false;
      this.coins = coins;
      return true;
    };

    try {
      return await once();
    } catch {
      if (this.fixedBase) return false;
      await this.resolveBase({ force: true });
      if (!this.endpoint(path)) return false;
      try {
        return await once();
      } catch {
        return false;
      }
    }
  }

  async spendCoins(amount) {
    if (amount > this.coins) return false;
    return this.mutate('spend', amount);
  }

  async addCoins(amount) {
    return this.mutate('credit', amount);
  }
}
