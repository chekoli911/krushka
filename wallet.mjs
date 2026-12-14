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
 * Base URL of the Arena-Collection balance HTTP server (no trailing slash).
 * Owner sets this after exposing the Mac bot via Cloudflare Tunnel / ngrok.
 * Example: 'https://krushka-balance.example.com'
 * Leave empty to keep the UI on «—» without crashing (demo/guest still works).
 * See docs/balance-api.md.
 */
export let BALANCE_API_URL = 'https://3c58a533f6c459.app.lhr.life';

function normalizeBase(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

// Coin balance comes from Arena-Collection on the owner's Mac — not Firebase.
export class Wallet {
  constructor(userId, initData = '', baseUrl = BALANCE_API_URL) {
    this.userId = userId;
    this.initData = initData || '';
    this.baseUrl = normalizeBase(baseUrl);
    this.coins = 0;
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
    const base = this.endpoint('balance');
    if (!base) return false;
    try {
      const url = new URL(base);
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
    } catch {
      return false;
    }
  }

  // Optional write path on the same host (see docs/balance-api.md).
  // Keeps start/prize flows working without Firebase.
  async mutate(path, amount) {
    if (!this.userId || !Number.isSafeInteger(amount) || amount <= 0) return false;
    const endpoint = this.endpoint(path);
    if (!endpoint) return false;
    try {
      const response = await fetch(endpoint, {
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
    } catch {
      return false;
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
